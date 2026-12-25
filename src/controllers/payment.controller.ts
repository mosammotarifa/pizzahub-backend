import type { NextFunction, Request, Response } from "express";
import { ObjectId, type Filter } from "mongodb";
import type Stripe from "stripe";
import { db } from "../config/db.js";
import { env } from "../config/env.js";
import { stripe } from "../config/stripe.js";
import type { Order } from "../types/order.types.js";
import type { Payment } from "../types/payment.types.js";
import type { Restaurant } from "../types/restaurant.types.js";
import {
  buildPagination,
  getObjectIdParam,
  getRouteParam,
  parseBody,
  parseQuery,
  requireUserId,
} from "../utils/request.js";
import {
  markPendingPaymentStatus,
  markStripePaymentPaid,
  refundStripePayment,
} from "../utils/stripe-payment.js";
import {
  createStripeCheckoutSessionSchema,
  listPaymentsQuerySchema,
  refundStripePaymentSchema,
} from "../validators/payment.validator.js";

const extractMetadataIds = (
  metadata: Stripe.Metadata | null | undefined,
): { orderId: ObjectId; paymentId: ObjectId } | null => {
  const orderId = metadata?.orderId;
  const paymentId = metadata?.paymentId;

  if (
    !orderId ||
    !paymentId ||
    !ObjectId.isValid(orderId) ||
    !ObjectId.isValid(paymentId)
  ) {
    return null;
  }

  return {
    orderId: new ObjectId(orderId),
    paymentId: new ObjectId(paymentId),
  };
};

const hydratePayments = async (payments: Payment[]) => {
  if (payments.length === 0) return [];

  const orderIds = Array.from(
    new Map(payments.map((p) => [p.orderId.toHexString(), p.orderId])).values(),
  );
  const customerObjectIds = Array.from(
    new Set(payments.map((p) => p.customerId)),
  )
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const [orders, customers] = await Promise.all([
    db
      .collection<Order>("orders")
      .find(
        { _id: { $in: orderIds } },
        {
          projection: {
            _id: 1,
            orderNumber: 1,
            pricing: 1,
            orderStatus: 1,
            restaurantId: 1,
          },
        },
      )
      .toArray(),
    customerObjectIds.length > 0
      ? db
          .collection<{ _id: ObjectId; name?: string; email?: string }>("user")
          .find(
            { _id: { $in: customerObjectIds } },
            { projection: { _id: 1, name: 1, email: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
  ]);

  const restaurantIds = Array.from(
    new Map(
      orders.map((o) => [o.restaurantId.toHexString(), o.restaurantId]),
    ).values(),
  );

  const restaurants =
    restaurantIds.length > 0
      ? await db
          .collection<Restaurant>("restaurants")
          .find(
            { _id: { $in: restaurantIds } },
            { projection: { _id: 1, name: 1 } },
          )
          .toArray()
      : [];

  const restaurantsById = new Map(
    restaurants.map((r) => [
      r._id.toHexString(),
      { id: r._id.toHexString(), name: r.name },
    ]),
  );

  const customersById = new Map(
    customers.map((u) => [
      u._id.toHexString(),
      {
        id: u._id.toHexString(),
        name: u.name ?? "Customer",
        email: u.email ?? "",
      },
    ]),
  );

  const ordersById = new Map(
    orders.map((o) => [
      o._id.toHexString(),
      {
        id: o._id.toHexString(),
        orderNumber: o.orderNumber,
        totalAmount: o.pricing.total,
        status: o.orderStatus,
        restaurant: restaurantsById.get(o.restaurantId.toHexString()) ?? null,
      },
    ]),
  );

  return payments.map((p) => ({
    ...p,
    id: p._id.toHexString(),
    orderId: p.orderId.toHexString(),
    userId: p.customerId,
    amount: Math.round(p.amount) / 100,
    amountMinor: p.amount,
    paymentMethod: p.method,
    stripeSessionId: p.gatewayPaymentId,
    stripePaymentIntentId: p.transactionId,
    order: {
      ...(ordersById.get(p.orderId.toHexString()) ?? {
        id: p.orderId.toHexString(),
      }),
      customer: customersById.get(p.customerId) ?? null,
    },
  }));
};

const listPayments = async (
  req: Request,
  res: Response,
  baseFilter: Filter<Payment>,
): Promise<void> => {
  const query = parseQuery(listPaymentsQuerySchema, req, res);
  if (!query) return;

  const { page, limit, status, method } = query;
  const skip = (page - 1) * limit;

  const filter: Filter<Payment> = {
    ...baseFilter,
    ...(status !== undefined ? { status } : {}),
    ...(method !== undefined ? { method } : {}),
  };

  const paymentsCollection = db.collection<Payment>("payments");

  const [rawPayments, total] = await Promise.all([
    paymentsCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    paymentsCollection.countDocuments(filter),
  ]);

  const payments = await hydratePayments(rawPayments);
  const pagination = buildPagination(total, page, limit);

  res.status(200).json({
    success: true,
    payments,
    data: payments,
    pagination,
    meta: pagination,
  });
};

export const createStripeCheckoutSession = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(createStripeCheckoutSessionSchema, req, res);
    if (!data) return;

    const orderObjectId = new ObjectId(data.orderId);

    const order = await db.collection<Order>("orders").findOne({
      _id: orderObjectId,
      customerId: userId,
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found",
      });
      return;
    }

    if (order.paymentMethod !== "stripe") {
      res.status(400).json({
        success: false,
        message: "This order uses Cash on Delivery, so online payment is not needed.",
      });
      return;
    }

    if (
      order.orderStatus === "cancelled" ||
      order.orderStatus === "rejected"
    ) {
      res.status(400).json({
        success: false,
        message: "You can't pay for an order that was cancelled or rejected.",
      });
      return;
    }

    if (order.paymentStatus !== "pending" && order.paymentStatus !== "failed") {
      res.status(400).json({
        success: false,
        message: "This order does not require payment right now.",
      });
      return;
    }

    const payment = await db.collection<Payment>("payments").findOne({
      orderId: order._id,
      customerId: userId,
      method: "stripe",
      status: { $in: ["pending", "failed"] },
    });

    if (!payment) {
      res.status(404).json({
        success: false,
        message: "We couldn't find a pending payment for this order. Please contact support.",
      });
      return;
    }

    // Reuse an existing open Stripe Checkout session if one was already created
    if (payment.gatewayPaymentId) {
      try {
        const existingSession = await stripe.checkout.sessions.retrieve(
          payment.gatewayPaymentId,
        );

        if (existingSession.payment_status === "paid") {
          await markStripePaymentPaid({
            orderId: order._id,
            paymentId: payment._id,
            sessionId: existingSession.id,
            transactionId:
              typeof existingSession.payment_intent === "string"
                ? existingSession.payment_intent
                : null,
          });

          res.status(400).json({
            success: false,
            message: "This order has already been paid",
          });
          return;
        }

        if (existingSession.status === "open" && existingSession.url) {
          const payload = {
            checkoutUrl: existingSession.url,
            url: existingSession.url,
            sessionId: existingSession.id,
          };
          res.status(200).json({
            success: true,
            message: "Stripe checkout session retrieved",
            ...payload,
            data: payload,
          });
          return;
        }
      } catch {
        // Fall through to create a fresh Checkout session if retrieval fails
      }
    }

    const frontendURL = env.FRONTEND_URL;
    const checkoutCurrency = env.STRIPE_CURRENCY;

    if (checkoutCurrency === "usd" && payment.amount < 50) {
      res.status(400).json({
        success: false,
        message: "Card checkout requires an order total of at least $0.50.",
      });
      return;
    }

    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        currency: checkoutCurrency,
        ...(req.user?.email ? { customer_email: req.user.email } : {}),
        line_items: [
          {
            price_data: {
              currency: checkoutCurrency,
              product_data: {
                name: `PizzaHub Order ${order.orderNumber}`,
              },
              unit_amount: payment.amount,
            },
            quantity: 1,
          },
        ],
        client_reference_id: order._id.toString(),
        metadata: {
          orderId: order._id.toString(),
          paymentId: payment._id.toString(),
        },
        payment_intent_data: {
          metadata: {
            orderId: order._id.toString(),
            paymentId: payment._id.toString(),
          },
        },
        success_url: `${frontendURL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${frontendURL}/checkout/cancel?order_id=${order._id.toString()}`,
      },
      {
        idempotencyKey: `pizzahub-order-${order._id.toString()}-${Date.now()}`,
      },
    );

    const now = new Date();
    await Promise.all([
      db.collection<Payment>("payments").updateOne(
        { _id: payment._id },
        {
          $set: {
            gateway: "stripe",
            currency: checkoutCurrency.toUpperCase(),
            status: "pending",
            gatewayPaymentId: session.id,
            updatedAt: now,
          },
        },
      ),
      db.collection<Order>("orders").updateOne(
        { _id: order._id, paymentStatus: "failed" },
        {
          $set: {
            paymentStatus: "pending",
            updatedAt: now,
          },
        },
      ),
    ]);

    const sessionPayload = {
      checkoutUrl: session.url,
      url: session.url,
      sessionId: session.id,
    };

    res.status(200).json({
      success: true,
      message: "Stripe checkout session created",
      ...sessionPayload,
      data: sessionPayload,
    });
  } catch (error) {
    next(error);
  }
};

export const verifyStripeSession = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const sessionId = getRouteParam(req, "sessionId");

    if (!sessionId || !sessionId.startsWith("cs_")) {
      res.status(400).json({
        success: false,
        message: "We couldn't verify this payment link. Please try checking out again.",
      });
      return;
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const ids = extractMetadataIds(session.metadata);

    if (!ids) {
      res.status(400).json({
        success: false,
        message: "We couldn't match this payment to an order. Please check your orders page.",
      });
      return;
    }

    const order = await db.collection<Order>("orders").findOne({
      _id: ids.orderId,
      customerId: userId,
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found",
      });
      return;
    }

    if (session.payment_status === "paid") {
      await markStripePaymentPaid({
        orderId: ids.orderId,
        paymentId: ids.paymentId,
        sessionId: session.id,
        transactionId:
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : null,
      });
    } else if (session.status === "expired") {
      await markPendingPaymentStatus({
        orderId: ids.orderId,
        paymentId: ids.paymentId,
        status: "cancelled",
      });
    }

    const [updatedOrder, updatedPayment] = await Promise.all([
      db.collection<Order>("orders").findOne({ _id: order._id }),
      db.collection<Payment>("payments").findOne({ _id: ids.paymentId }),
    ]);

    const [serializedPayment] = updatedPayment
      ? await hydratePayments([updatedPayment])
      : [null];

    const verifyPayload = {
      paid:
        session.payment_status === "paid" ||
        updatedPayment?.status === "paid",
      status: updatedPayment?.status ?? session.payment_status,
      orderId: order._id.toHexString(),
      sessionStatus: session.status,
      stripePaymentStatus: session.payment_status,
      order: updatedOrder,
      payment: serializedPayment,
    };

    res.status(200).json({
      success: true,
      ...verifyPayload,
      data: verifyPayload,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyPayments = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    await listPayments(req, res, { customerId: userId });
  } catch (error) {
    next(error);
  }
};

export const getPaymentByOrderId = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const orderId = getObjectIdParam(req, res, "orderId", "order");
    if (!orderId) return;

    const payment = await db.collection<Payment>("payments").findOne({
      orderId,
      customerId: userId,
    });

    if (!payment) {
      res.status(404).json({
        success: false,
        message: "Payment not found",
      });
      return;
    }

    const [serialized] = await hydratePayments([payment]);

    res.status(200).json({
      success: true,
      payment: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllPaymentsForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await listPayments(req, res, {});
  } catch (error) {
    next(error);
  }
};

export const refundOrderPaymentForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const orderId = getObjectIdParam(req, res, "orderId", "order");
    if (!orderId) return;

    const data = parseBody(refundStripePaymentSchema, req, res);
    if (!data) return;

    const payment = await db.collection<Payment>("payments").findOne({
      orderId,
    });

    if (!payment) {
      res.status(404).json({
        success: false,
        message: "Payment record not found",
      });
      return;
    }

    if (payment.method !== "stripe") {
      res.status(400).json({
        success: false,
        message: "Cash on Delivery payments cannot be refunded online.",
      });
      return;
    }

    if (payment.status !== "paid") {
      res.status(400).json({
        success: false,
        message: `This payment cannot be refunded right now because its status is ${payment.status}.`,
      });
      return;
    }

    const stripeReason: Stripe.RefundCreateParams.Reason | undefined =
      data.reason === "duplicate" ||
      data.reason === "fraudulent" ||
      data.reason === "requested_by_customer"
        ? data.reason
        : data.reason
          ? "requested_by_customer"
          : undefined;

    const refund = await refundStripePayment(payment, stripeReason);
    const updatedPayment = await db
      .collection<Payment>("payments")
      .findOne({ _id: payment._id });
    const [serialized] = updatedPayment
      ? await hydratePayments([updatedPayment])
      : [null];

    res.status(200).json({
      success: true,
      message: "Stripe payment refunded successfully",
      refundId: refund.id,
      payment: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const stripeWebhookHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const signature = req.headers["stripe-signature"];
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    res.status(503).send("Stripe webhook secret is not configured");
    return;
  }

  if (!signature) {
    res.status(400).send("Missing Stripe signature");
    return;
  }

  if (!Buffer.isBuffer(req.body)) {
    res.status(400).send("Invalid webhook payload; raw request body is required");
    return;
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      webhookSecret,
    );
  } catch (error) {
    console.error("Stripe webhook verification failed:", error);
    res.status(400).send("Invalid webhook signature");
    return;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;

        if (session.payment_status === "paid") {
          const ids = extractMetadataIds(session.metadata);
          if (!ids) {
            res.status(400).send("Invalid or missing order metadata");
            return;
          }

          await markStripePaymentPaid({
            orderId: ids.orderId,
            paymentId: ids.paymentId,
            sessionId: session.id,
            transactionId:
              typeof session.payment_intent === "string"
                ? session.payment_intent
                : null,
          });
        }
        break;
      }

      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        const ids = extractMetadataIds(session.metadata);

        if (ids) {
          await markPendingPaymentStatus({
            orderId: ids.orderId,
            paymentId: ids.paymentId,
            status: "cancelled",
          });
        }
        break;
      }

      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const ids = extractMetadataIds(session.metadata);

        if (ids) {
          await markPendingPaymentStatus({
            orderId: ids.orderId,
            paymentId: ids.paymentId,
            status: "failed",
          });
        }
        break;
      }

      case "payment_intent.payment_failed": {
        const intent = event.data.object as Stripe.PaymentIntent;
        const ids = extractMetadataIds(intent.metadata);

        if (ids) {
          await markPendingPaymentStatus({
            orderId: ids.orderId,
            paymentId: ids.paymentId,
            status: "failed",
          });
        }
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        if (charge.refunded && typeof charge.payment_intent === "string") {
          const payment = await db.collection<Payment>("payments").findOne({
            transactionId: charge.payment_intent,
            method: "stripe",
          });

          if (payment && payment.status !== "refunded") {
            const now = new Date();
            await Promise.all([
              db.collection<Payment>("payments").updateOne(
                { _id: payment._id },
                {
                  $set: {
                    status: "refunded",
                    refundedAt: now,
                    updatedAt: now,
                  },
                },
              ),
              db.collection<Order>("orders").updateOne(
                { _id: payment.orderId },
                {
                  $set: {
                    paymentStatus: "refunded",
                    updatedAt: now,
                  },
                },
              ),
            ]);
          }
        }
        break;
      }

      default:
        break;
    }

    res.status(200).json({ received: true });
  } catch (error) {
    next(error);
  }
};
