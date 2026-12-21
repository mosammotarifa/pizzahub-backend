import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import type { Cart, CartItem } from "../types/cart.types.js";
import type { Food } from "../types/food.types.js";
import type { Restaurant } from "../types/restaurant.types.js";
import {
  getEffectiveFoodPrice,
  getObjectIdParam,
  parseBody,
  requireUserId,
} from "../utils/request.js";
import {
  addToCartSchema,
  removeCartItemSchema,
  updateCartItemQuantitySchema,
} from "../validators/cart.validator.js";

const resolveFoodUnitPrice = (
  food: Food,
  variantName: string | null | undefined,
  res: Response,
): number | null => {
  if (!variantName) {
    return getEffectiveFoodPrice(food);
  }

  const variant = food.variants.find((item) => item.name === variantName);

  if (!variant) {
    res.status(400).json({
      success: false,
      message: "Invalid food variant",
    });
    return null;
  }

  return variant.price;
};

const hydrateCart = async (cart: Cart | null) => {
  if (!cart || cart.items.length === 0) {
    return null;
  }

  const foodIds = cart.items.map((item) => item.foodId);

  const [foods, restaurant] = await Promise.all([
    db
      .collection<Food>("foods")
      .find({ _id: { $in: foodIds }, isDeleted: false })
      .toArray(),
    db.collection<Restaurant>("restaurants").findOne(
      { _id: cart.restaurantId },
      {
        projection: {
          _id: 1,
          name: 1,
          slug: 1,
          logo: 1,
          approvalStatus: 1,
          isOpen: 1,
          deliveryFee: 1,
          address: 1,
        },
      },
    ),
  ]);

  const foodsById = new Map(
    foods.map((food) => [food._id.toHexString(), food]),
  );

  const cartItems = cart.items.map((item) => {
    const food = foodsById.get(item.foodId.toHexString()) ?? null;
    const foodId = item.foodId.toHexString();

    return {
      ...item,
      id: `${foodId}-${item.variantName ?? "default"}`,
      cartId: cart._id.toHexString(),
      foodId,
      price: item.unitPrice,
      food: food
        ? {
            ...food,
            id: food._id.toHexString(),
            restaurantId: food.restaurantId.toHexString(),
            menuCategoryId: food.menuCategoryId
              ? food.menuCategoryId.toHexString()
              : null,
            image: food.images[0] ?? null,
            discountPrice: food.discountPrice ?? null,
          }
        : null,
      isAvailable: Boolean(food && food.isAvailable),
      subtotal: item.unitPrice * item.quantity,
    };
  });

  const subtotal = cartItems.reduce(
    (total, item) => total + item.subtotal,
    0,
  );
  const totalItems = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return {
    ...cart,
    id: cart._id.toHexString(),
    userId: cart.customerId,
    restaurantId: cart.restaurantId.toHexString(),
    restaurant: restaurant
      ? {
          id: restaurant._id.toHexString(),
          _id: restaurant._id,
          name: restaurant.name,
          slug: restaurant.slug,
          logo: restaurant.logo ?? null,
          image: restaurant.logo ?? null,
          approvalStatus: restaurant.approvalStatus,
          isOpen: restaurant.isOpen,
          deliveryFee: restaurant.deliveryFee ?? null,
          address: restaurant.address,
        }
      : null,
    items: cartItems,
    subtotal,
    totalAmount: subtotal,
    totalItems,
  };
};

export const addToCart = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(addToCartSchema, req, res);
    if (!data) return;

    const foodObjectId = new ObjectId(data.foodId);

    const food = await db.collection<Food>("foods").findOne({
      _id: foodObjectId,
      isAvailable: true,
      isDeleted: false,
      ...(data.restaurantId !== undefined
        ? { restaurantId: new ObjectId(data.restaurantId) }
        : {}),
    });

    if (!food) {
      res.status(404).json({
        success: false,
        message: "Sorry, this item is currently unavailable.",
      });
      return;
    }

    const restaurant = await db.collection<Restaurant>("restaurants").findOne({
      _id: food.restaurantId,
      approvalStatus: "approved",
    });

    if (!restaurant) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    const unitPrice = resolveFoodUnitPrice(food, data.variantName, res);
    if (unitPrice === null) return;

    const carts = db.collection<Cart>("carts");
    const existingCart = await carts.findOne({ customerId: userId });

    if (
      existingCart &&
      existingCart.items.length > 0 &&
      !existingCart.restaurantId.equals(restaurant._id)
    ) {
      const existingRestaurant = await db
        .collection<Restaurant>("restaurants")
        .findOne(
          { _id: existingCart.restaurantId },
          { projection: { name: 1 } },
        );

      const message = existingRestaurant?.name
        ? `Your cart already has items from ${existingRestaurant.name}. You can only order from one restaurant at a time—clear your cart to add items from ${restaurant.name}.`
        : `You can only order from one restaurant at a time. Clear your cart first to add items from ${restaurant.name}.`;

      res.status(409).json({
        success: false,
        message,
      });
      return;
    }

    const normalizedVariant = data.variantName ?? null;
    const item: CartItem = {
      foodId: food._id,
      quantity: data.quantity,
      variantName: normalizedVariant,
      unitPrice,
    };

    if (!existingCart) {
      const cart: Cart = {
        _id: new ObjectId(),
        customerId: userId,
        restaurantId: restaurant._id,
        items: [item],
        updatedAt: new Date(),
      };

      await carts.insertOne(cart);
    } else if (existingCart.items.length === 0) {
      await carts.updateOne(
        { _id: existingCart._id },
        {
          $set: {
            restaurantId: restaurant._id,
            items: [item],
            updatedAt: new Date(),
          },
        },
      );
    } else {
      const existingItem = existingCart.items.find(
        (cartItem) =>
          cartItem.foodId.equals(food._id) &&
          cartItem.variantName === normalizedVariant,
      );

      if (existingItem) {
        if (existingItem.quantity + data.quantity > 100) {
          res.status(400).json({
            success: false,
            message: "You can order up to 100 of the same item at a time.",
          });
          return;
        }

        await carts.updateOne(
          {
            _id: existingCart._id,
            items: {
              $elemMatch: {
                foodId: food._id,
                variantName: normalizedVariant,
              },
            },
          },
          {
            $inc: { "items.$.quantity": data.quantity },
            $set: {
              "items.$.unitPrice": unitPrice,
              updatedAt: new Date(),
            },
          },
        );
      } else {
        await carts.updateOne(
          { _id: existingCart._id },
          {
            $push: { items: item },
            $set: { updatedAt: new Date() },
          },
        );
      }
    }

    const updatedCart = await carts.findOne({ customerId: userId });
    const hydratedCart = await hydrateCart(updatedCart);

    res.status(200).json({
      success: true,
      message: "Food added to cart successfully",
      cart: hydratedCart,
      data: hydratedCart,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyCart = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const cart = await db.collection<Cart>("carts").findOne({
      customerId: userId,
    });

    const hydratedCart = await hydrateCart(cart);

    if (!hydratedCart) {
      res.status(200).json({
        success: true,
        cart: null,
        data: null,
        message: "Your cart is empty",
      });
      return;
    }

    res.status(200).json({
      success: true,
      cart: hydratedCart,
      data: hydratedCart,
    });
  } catch (error) {
    next(error);
  }
};

export const updateCartItemQuantity = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const foodObjectId = getObjectIdParam(req, res, "foodId", "food");
    if (!foodObjectId) return;

    const data = parseBody(updateCartItemQuantitySchema, req, res);
    if (!data) return;

    const carts = db.collection<Cart>("carts");
    const cart = await carts.findOne({ customerId: userId });

    if (!cart) {
      res.status(404).json({
        success: false,
        message: "Cart not found",
      });
      return;
    }

    const normalizedVariant = data.variantName ?? null;
    const item = cart.items.find(
      (cartItem) =>
        cartItem.foodId.equals(foodObjectId) &&
        cartItem.variantName === normalizedVariant,
    );

    if (!item) {
      res.status(404).json({
        success: false,
        message: "Cart item not found",
      });
      return;
    }

    const food = await db.collection<Food>("foods").findOne({
      _id: foodObjectId,
      restaurantId: cart.restaurantId,
      isAvailable: true,
      isDeleted: false,
    });

    if (!food) {
      res.status(400).json({
        success: false,
        message: "Sorry, this item is no longer available.",
      });
      return;
    }

    const unitPrice = resolveFoodUnitPrice(food, data.variantName, res);
    if (unitPrice === null) return;

    const result = await carts.updateOne(
      {
        _id: cart._id,
        items: {
          $elemMatch: {
            foodId: foodObjectId,
            variantName: normalizedVariant,
          },
        },
      },
      {
        $set: {
          "items.$.quantity": data.quantity,
          "items.$.unitPrice": unitPrice,
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Cart item not found",
      });
      return;
    }

    const updatedCart = await carts.findOne({ customerId: userId });
    const hydratedCart = await hydrateCart(updatedCart);

    res.status(200).json({
      success: true,
      message: "Cart quantity updated",
      cart: hydratedCart,
      data: hydratedCart,
    });
  } catch (error) {
    next(error);
  }
};

export const removeCartItem = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const foodObjectId = getObjectIdParam(req, res, "foodId", "food");
    if (!foodObjectId) return;

    const rawRemoveInput =
      req.body !== undefined &&
      typeof req.body === "object" &&
      req.body !== null &&
      Object.keys(req.body as Record<string, unknown>).length > 0
        ? req.body
        : req.query.variantName !== undefined
          ? { variantName: req.query.variantName }
          : {};

    const bodyResult = removeCartItemSchema.safeParse(rawRemoveInput);
    if (!bodyResult.success) {
      res.status(400).json({
        success: false,
        message: "Please check your input",
        errors: bodyResult.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const normalizedVariant = bodyResult.data.variantName ?? null;

    const carts = db.collection<Cart>("carts");
    const result = await carts.updateOne(
      {
        customerId: userId,
        items: {
          $elemMatch: {
            foodId: foodObjectId,
            variantName: normalizedVariant,
          },
        },
      },
      {
        $pull: {
          items: {
            foodId: foodObjectId,
            variantName: normalizedVariant,
          },
        },
        $set: {
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Cart item not found",
      });
      return;
    }

    let cart = await carts.findOne({ customerId: userId });

    if (cart && cart.items.length === 0) {
      await carts.deleteOne({ _id: cart._id });
      cart = null;
    }

    const hydratedCart = await hydrateCart(cart);

    res.status(200).json({
      success: true,
      message: "Item removed from cart",
      cart: hydratedCart,
      data: hydratedCart,
    });
  } catch (error) {
    next(error);
  }
};

export const clearCart = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const result = await db.collection<Cart>("carts").deleteOne({
      customerId: userId,
    });

    if (result.deletedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Cart not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Cart cleared successfully",
      cart: null,
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export const validateCart = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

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
    });

    if (!restaurant || !restaurant.isOpen) {
      res.status(400).json({
        success: false,
        message: !restaurant
          ? "This restaurant is currently unavailable for orders."
          : "This restaurant is currently closed. Please check back when they open.",
      });
      return;
    }

    const foodIds = cart.items.map((item) => item.foodId);

    const foods = await db
      .collection<Food>("foods")
      .find({
        _id: { $in: foodIds },
        restaurantId: cart.restaurantId,
      })
      .toArray();

    const foodsById = new Map(
      foods.map((food) => [food._id.toHexString(), food]),
    );

    const issues: string[] = [];
    let subtotal = 0;

    for (const item of cart.items) {
      const food = foodsById.get(item.foodId.toHexString());

      if (!food || !food.isAvailable || food.isDeleted) {
        issues.push(`Food ${item.foodId} is unavailable`);
        continue;
      }

      let currentPrice = getEffectiveFoodPrice(food);

      if (item.variantName) {
        const variant = food.variants.find(
          (v) => v.name === item.variantName,
        );

        if (!variant) {
          issues.push(`${food.name}: selected variant is unavailable`);
          continue;
        }

        currentPrice = variant.price;
      }

      if (currentPrice !== item.unitPrice) {
        issues.push(
          `${food.name}: price changed from ${item.unitPrice} to ${currentPrice}`,
        );
      }

      subtotal += currentPrice * item.quantity;
    }

    const hydratedCart = await hydrateCart(cart);

    if (issues.length > 0) {
      const payload = {
        isValid: false,
        valid: false,
        issues,
        errors: issues,
        currentSubtotal: subtotal,
        subtotal,
        cart: hydratedCart,
      };
      res.status(200).json({
        success: true,
        ...payload,
        data: payload,
        message: "Please review your cart before checkout",
      });
      return;
    }

    const payload = {
      isValid: true,
      valid: true,
      issues: [],
      subtotal,
      cart: hydratedCart,
    };

    res.status(200).json({
      success: true,
      ...payload,
      data: payload,
      message: "Cart is valid and ready for checkout",
    });
  } catch (error) {
    next(error);
  }
};
