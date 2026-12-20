import { randomBytes } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { ObjectId, type Filter } from "mongodb";
import { db, runInTransaction } from "../config/db.js";
import { env } from "../config/env.js";
import type { Cart } from "../types/cart.types.js";
import type { Food } from "../types/food.types.js";
import type { Restaurant } from "../types/restaurant.types.js";
import type { Address } from "../types/address.types.js";
import type { Order, OrderStatus } from "../types/order.types.js";
import type { Payment } from "../types/payment.types.js";
import {
  createOrderSchema,
  listOrdersQuerySchema,
  updateAdminOrderStatusSchema,
  updateRestaurantOrderStatusSchema,
} from "../validators/order.validator.js";
import {
  buildPagination,
  getObjectIdParam,
  parseBody,
  parseQuery,
  requireUserId,
} from "../utils/request.js";
import {
  handleOrderCancellationPayment,
  markCodPaidIfApplicable,
} from "../utils/stripe-payment.js";
import { findOwnerRestaurant } from "../utils/restaurant.js";

const ensureOrderPayableForProgress = (
  order: Pick<Order, "paymentMethod" | "paymentStatus">,
  targetStatus: OrderStatus,
  res: Response,
): boolean => {
  if (
    order.paymentMethod === "stripe" &&
    order.paymentStatus !== "paid" &&
    targetStatus !== "cancelled" &&
    targetStatus !== "rejected"
  ) {
    res.status(400).json({
      success: false,
      message: "Cannot confirm or advance a Stripe order before payment is completed",
    });
    return false;
  }

  return true;
};

const listOrders = async (
  req: Request,
  res: Response,
  baseFilter: Filter<Order>,
): Promise<void> => {
  const query = parseQuery(listOrdersQuerySchema, req, res);
  if (!query) return;

  const { page, limit, status } = query;
  const skip = (page - 1) * limit;

  const filter: Filter<Order> = {
    ...baseFilter,
    ...(status !== undefined ? { orderStatus: status } : {}),
  };

  const ordersCollection = db.collection<Order>("orders");

  const [orders, total] = await Promise.all([
    ordersCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    ordersCollection.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    orders,
    pagination: buildPagination(total, page, limit),
  });
};

export const createOrder = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const orderData = parseBody(createOrderSchema, req, res);
    if (!orderData) return;

    const cart = await db.collection<Cart>("carts").findOne({
      customerId: userId,
    });

    if (!cart || cart.items.length === 0) {
      res.status(400).json({
        success: false,
        message: "Your cart is empty",
      });
      return;
    }

    const restaurant = await db.collection<Restaurant>("restaurants").findOne({
      _id: cart.restaurantId,
      approvalStatus: "approved",
      isOpen: true,
    });

    if (!restaurant) {
      res.status(400).json({
        success: false,
        message: "Restaurant is currently unavailable",
      });
      return;
    }

    const foodIds = cart.items.map((item) => item.foodId);

    const foods = await db
      .collection<Food>("foods")
      .find({
        _id: { $in: foodIds },
        restaurantId: cart.restaurantId,
        isAvailable: true,
        isDeleted: false,
      })
      .toArray();

    const foodsById = new Map(
      foods.map((food) => [food._id.toHexString(), food]),
    );

    if (cart.items.some((item) => !foodsById.has(item.foodId.toHexString()))) {
      res.status(400).json({
        success: false,
        message: "Some foods in your cart are unavailable",
      });
      return;
    }

    const orderItems: Order["items"] = [];

    for (const item of cart.items) {
      const food = foodsById.get(item.foodId.toHexString());

      if (!food) {
        res.status(400).json({
          success: false,
          message: "Food not found",
        });
        return;
      }

      let unitPrice = food.price;

      if (item.variantName) {
        const variant = food.variants.find(
          (v) => v.name === item.variantName,
        );

        if (!variant) {
          res.status(400).json({
            success: false,
            message: `${food.name}: selected variant is unavailable`,
          });
          return;
        }

        unitPrice = variant.price;
      }

      orderItems.push({
        foodId: food._id,
        foodName: food.name,
        image: food.images[0] ?? null,
        quantity: item.quantity,
        variantName: item.variantName,
        unitPrice,
        subtotal: unitPrice * item.quantity,
      });
    }

    let deliveryAddress = null;

    if (orderData.orderType === "delivery") {
      const address = await db.collection<Address>("addresses").findOne({
        _id: new ObjectId(orderData.addressId),
        customerId: userId,
        isDeleted: false,
      });

      if (!address) {
        res.status(404).json({
          success: false,
          message: "Delivery address not found",
        });
        return;
      }

      deliveryAddress = {
        recipientName: address.recipientName,
        phone: address.phone,
        street: address.street,
        area: address.area,
        city: address.city,
      };
    }

    const subtotal = orderItems.reduce(
      (total, item) => total + item.subtotal,
      0,
    );
    const deliveryFee =
      orderData.orderType === "delivery" ? env.DELIVERY_FEE : 0;
    const discount = 0;
    const total = subtotal + deliveryFee - discount;

    const pickupLocation =
      orderData.orderType === "pickup"
        ? {
            restaurantName: restaurant.name,
            address: `${restaurant.address.street}, ${restaurant.address.area}, ${restaurant.address.city}`,
            phone: restaurant.contact.phone,
          }
        : null;

    const orderNumber = `PH-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const now = new Date();

    const order: Order = {
      _id: new ObjectId(),
      orderNumber,
      customerId: userId,
      restaurantId: restaurant._id,
      items: orderItems,
      orderType: orderData.orderType,
      deliveryAddress,
      pickupLocation,
      pricing: {
        subtotal,
        deliveryFee,
        discount,
        total,
      },
      paymentMethod: orderData.paymentMethod,
      paymentStatus: "pending",
      orderStatus: "pending",
      notes: orderData.notes ?? null,
      createdAt: now,
      updatedAt: now,
    };

    const payment: Payment = {
      _id: new ObjectId(),
      orderId: order._id,
      customerId: userId,
      method: order.paymentMethod,
      gateway: order.paymentMethod === "cod" ? null : order.paymentMethod,
      amount: Math.round(order.pricing.total * 100),
      currency: "BDT",
      status: "pending",
      transactionId: null,
      gatewayPaymentId: null,
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await runInTransaction(
      async (session) => {
        const sessionOptions = session ? { session } : undefined;
        await db.collection<Order>("orders").insertOne(order, sessionOptions);
        await db.collection<Payment>("payments").insertOne(payment, sessionOptions);
        await db
          .collection<Cart>("carts")
          .deleteOne({ customerId: userId }, sessionOptions);
      },
      async () => {
        await Promise.all([
          db.collection<Payment>("payments").deleteOne({ _id: payment._id }),
          db.collection<Order>("orders").deleteOne({ _id: order._id }),
        ]);
      },
    );

    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      order,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyOrders = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    await listOrders(req, res, { customerId: userId });
  } catch (error) {
    next(error);
  }
};

export const getOrderById = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const orderId = getObjectIdParam(req, res, "id", "order");
    if (!orderId) return;

    const order = await db.collection<Order>("orders").findOne({
      _id: orderId,
      customerId: userId,
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    next(error);
  }
};

export const cancelMyOrder = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const orderId = getObjectIdParam(req, res, "id", "order");
    if (!orderId) return;

    const cancelledOrder = await db.collection<Order>("orders").findOneAndUpdate(
      {
        _id: orderId,
        customerId: userId,
        orderStatus: { $in: ["pending", "confirmed"] },
      },
      {
        $set: {
          orderStatus: "cancelled",
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    if (!cancelledOrder) {
      res.status(400).json({
        success: false,
        message: "Order not found or can no longer be cancelled",
      });
      return;
    }

    await handleOrderCancellationPayment(cancelledOrder);

    res.status(200).json({
      success: true,
      message: "Order cancelled successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const getRestaurantOrders = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    await listOrders(req, res, { restaurantId: restaurant._id });
  } catch (error) {
    next(error);
  }
};

export const getRestaurantOrderById = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const orderId = getObjectIdParam(req, res, "id", "order");
    if (!orderId) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    const order = await db.collection<Order>("orders").findOne({
      _id: orderId,
      restaurantId: restaurant._id,
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    next(error);
  }
};

export const updateRestaurantOrderStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const orderId = getObjectIdParam(req, res, "id", "order");
    if (!orderId) return;

    const data = parseBody(updateRestaurantOrderStatusSchema, req, res);
    if (!data) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    const order = await db.collection<Order>("orders").findOne({
      _id: orderId,
      restaurantId: restaurant._id,
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found",
      });
      return;
    }

    const allowedTransitions: Partial<
      Record<OrderStatus, readonly OrderStatus[]>
    > = {
      pending: ["confirmed", "rejected"],
      confirmed: ["preparing"],
      preparing: ["ready"],
      ready:
        order.orderType === "delivery" ? ["out_for_delivery"] : ["delivered"],
      out_for_delivery: ["delivered"],
    };

    const allowed = allowedTransitions[order.orderStatus] ?? [];

    if (!allowed.includes(data.orderStatus)) {
      res.status(400).json({
        success: false,
        message: "Invalid order status transition",
      });
      return;
    }

    if (!ensureOrderPayableForProgress(order, data.orderStatus, res)) {
      return;
    }

    const updatedOrder = await db.collection<Order>("orders").findOneAndUpdate(
      {
        _id: order._id,
        restaurantId: restaurant._id,
        orderStatus: order.orderStatus,
      },
      {
        $set: {
          orderStatus: data.orderStatus,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    if (!updatedOrder) {
      res.status(409).json({
        success: false,
        message: "Order status changed concurrently; please refresh and try again",
      });
      return;
    }

    if (data.orderStatus === "rejected") {
      await handleOrderCancellationPayment(updatedOrder);
    } else if (data.orderStatus === "delivered") {
      await markCodPaidIfApplicable(updatedOrder);
    }

    res.status(200).json({
      success: true,
      message: "Order status updated successfully",
      orderStatus: data.orderStatus,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllOrdersForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await listOrders(req, res, {});
  } catch (error) {
    next(error);
  }
};

export const getOrderByIdForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const orderId = getObjectIdParam(req, res, "id", "order");
    if (!orderId) return;

    const order = await db.collection<Order>("orders").findOne({
      _id: orderId,
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    next(error);
  }
};

export const updateOrderStatusForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const orderId = getObjectIdParam(req, res, "id", "order");
    if (!orderId) return;

    const data = parseBody(updateAdminOrderStatusSchema, req, res);
    if (!data) return;

    const existingOrder = await db.collection<Order>("orders").findOne({
      _id: orderId,
      orderStatus: { $nin: ["delivered", "cancelled", "rejected"] },
    });

    if (!existingOrder) {
      res.status(404).json({
        success: false,
        message: "Order not found or already completed",
      });
      return;
    }

    if (!ensureOrderPayableForProgress(existingOrder, data.orderStatus, res)) {
      return;
    }

    const updatedOrder = await db.collection<Order>("orders").findOneAndUpdate(
      {
        _id: orderId,
        orderStatus: existingOrder.orderStatus,
      },
      {
        $set: {
          orderStatus: data.orderStatus,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    if (!updatedOrder) {
      res.status(404).json({
        success: false,
        message: "Order not found or already completed",
      });
      return;
    }

    if (
      data.orderStatus === "cancelled" ||
      data.orderStatus === "rejected"
    ) {
      await handleOrderCancellationPayment(updatedOrder);
    } else if (data.orderStatus === "delivered") {
      await markCodPaidIfApplicable(updatedOrder);
    }

    res.status(200).json({
      success: true,
      message: "Order status updated successfully",
      orderStatus: data.orderStatus,
    });
  } catch (error) {
    next(error);
  }
};
