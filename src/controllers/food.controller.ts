import type { Request, Response, NextFunction } from "express";
import { ObjectId, type Filter } from "mongodb";
import { db } from "../config/db.js";
import type { Food } from "../types/food.types.js";
import type { Restaurant } from "../types/restaurant.types.js";
import type { MenuCategory } from "../types/menu-category.types.js";
import {
  buildPagination,
  buildRegexFilter,
  getObjectIdParam,
  parseBody,
  parseQuery,
  requireUserId,
} from "../utils/request.js";
import { findOwnerRestaurant } from "../utils/restaurant.js";
import {
  createFoodSchema,
  listAdminFoodsQuerySchema,
  listMenuCategoryFoodsQuerySchema,
  listMyFoodsQuerySchema,
  listPublicFoodsQuerySchema,
  updateFoodAvailabilitySchema,
  updateFoodSchema,
} from "../validators/food.validator.js";

const buildFoodSearchFilter = (q?: string): Filter<Food> =>
  q !== undefined
    ? {
        $or: [
          { name: buildRegexFilter(q) },
          { description: buildRegexFilter(q) },
        ],
      }
    : {};

const paginateFoods = async (
  res: Response,
  filter: Filter<Food>,
  page: number,
  limit: number,
): Promise<void> => {
  const skip = (page - 1) * limit;
  const foodsCollection = db.collection<Food>("foods");

  const [foods, total] = await Promise.all([
    foodsCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    foodsCollection.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    count: foods.length,
    foods,
    pagination: buildPagination(total, page, limit),
  });
};

const softDeleteFoodByFilter = async (
  filter: Filter<Food>,
  res: Response,
): Promise<void> => {
  const result = await db.collection<Food>("foods").updateOne(
    { ...filter, isDeleted: false },
    {
      $set: {
        isDeleted: true,
        isAvailable: false,
        updatedAt: new Date(),
      },
    },
  );

  if (result.matchedCount === 0) {
    res.status(404).json({
      success: false,
      message: "Food not found or already deleted",
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: "Food moved to deleted items",
  });
};

const restoreFoodByFilter = async (
  filter: Filter<Food>,
  res: Response,
): Promise<void> => {
  const result = await db.collection<Food>("foods").updateOne(
    { ...filter, isDeleted: true },
    {
      $set: {
        isDeleted: false,
        updatedAt: new Date(),
      },
    },
  );

  if (result.matchedCount === 0) {
    res.status(404).json({
      success: false,
      message: "Deleted food not found",
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: "Food restored successfully",
  });
};

const permanentlyDeleteFoodByFilter = async (
  filter: Filter<Food>,
  res: Response,
): Promise<void> => {
  const result = await db
    .collection<Food>("foods")
    .deleteOne({ ...filter, isDeleted: true });

  if (result.deletedCount === 0) {
    res.status(404).json({
      success: false,
      message: "Deleted food not found",
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: "Food permanently deleted",
  });
};

export const createFood = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(createFoodSchema, req, res);
    if (!data) return;

    const restaurant = await findOwnerRestaurant(userId, res, {
      requireApproved: true,
    });
    if (!restaurant) return;

    const menuCategory = await db
      .collection<MenuCategory>("menuCategories")
      .findOne({
        _id: new ObjectId(data.menuCategoryId),
        restaurantId: restaurant._id,
        isActive: true,
      });

    if (!menuCategory) {
      res.status(404).json({
        success: false,
        message: "Active menu category not found",
      });
      return;
    }

    const now = new Date();
    const food: Food = {
      _id: new ObjectId(),
      restaurantId: restaurant._id,
      menuCategoryId: menuCategory._id,
      name: data.name,
      description: data.description,
      images: data.images,
      price: data.price,
      variants: data.variants,
      isAvailable: true,
      isDeleted: false,
      preparationTime: data.preparationTime,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection<Food>("foods").insertOne(food);

    res.status(201).json({
      success: true,
      message: "Food created successfully",
      food,
    });
  } catch (error) {
    next(error);
  }
};

export const getFoodsByRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const restaurantId = getObjectIdParam(
      req,
      res,
      "restaurantId",
      "restaurant",
    );
    if (!restaurantId) return;

    const query = parseQuery(listPublicFoodsQuerySchema, req, res);
    if (!query) return;

    const restaurant = await db.collection<Restaurant>("restaurants").findOne({
      _id: restaurantId,
      approvalStatus: "approved",
    });

    if (!restaurant) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    const filter: Filter<Food> = {
      restaurantId: restaurant._id,
      isAvailable: true,
      isDeleted: false,
      ...(query.menuCategoryId !== undefined
        ? { menuCategoryId: new ObjectId(query.menuCategoryId) }
        : {}),
      ...buildFoodSearchFilter(query.q),
    };

    await paginateFoods(res, filter, query.page, query.limit);
  } catch (error) {
    next(error);
  }
};

export const getFoodById = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    const food = await db.collection<Food>("foods").findOne({
      _id: foodId,
      isAvailable: true,
      isDeleted: false,
    });

    if (!food) {
      res.status(404).json({
        success: false,
        message: "Food not found",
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

    res.status(200).json({
      success: true,
      food,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyFoods = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const query = parseQuery(listMyFoodsQuerySchema, req, res);
    if (!query) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    const filter: Filter<Food> = {
      restaurantId: restaurant._id,
      isDeleted: false,
      ...(query.menuCategoryId !== undefined
        ? { menuCategoryId: new ObjectId(query.menuCategoryId) }
        : {}),
      ...(query.isAvailable !== undefined
        ? { isAvailable: query.isAvailable }
        : {}),
      ...buildFoodSearchFilter(query.q),
    };

    await paginateFoods(res, filter, query.page, query.limit);
  } catch (error) {
    next(error);
  }
};

export const updateFood = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    const data = parseBody(updateFoodSchema, req, res);
    if (!data) return;

    const restaurant = await findOwnerRestaurant(userId, res, {
      requireApproved: true,
    });
    if (!restaurant) return;

    const { menuCategoryId, ...restFields } = data;
    const updateData: Partial<Food> = {
      ...restFields,
      updatedAt: new Date(),
    };

    if (menuCategoryId !== undefined) {
      const menuCategory = await db
        .collection<MenuCategory>("menuCategories")
        .findOne({
          _id: new ObjectId(menuCategoryId),
          restaurantId: restaurant._id,
          isActive: true,
        });

      if (!menuCategory) {
        res.status(404).json({
          success: false,
          message: "Active menu category not found",
        });
        return;
      }

      updateData.menuCategoryId = menuCategory._id;
    }

    const result = await db.collection<Food>("foods").findOneAndUpdate(
      {
        _id: foodId,
        restaurantId: restaurant._id,
        isDeleted: false,
      },
      { $set: updateData },
      { returnDocument: "after" },
    );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Food not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Food updated successfully",
      food: result,
    });
  } catch (error) {
    next(error);
  }
};

export const updateFoodAvailability = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    const data = parseBody(updateFoodAvailabilitySchema, req, res);
    if (!data) return;

    const restaurant = await findOwnerRestaurant(userId, res, {
      requireApproved: true,
    });
    if (!restaurant) return;

    const result = await db.collection<Food>("foods").updateOne(
      {
        _id: foodId,
        restaurantId: restaurant._id,
        isDeleted: false,
      },
      {
        $set: {
          isAvailable: data.isAvailable,
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Food not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: `Food ${data.isAvailable ? "activated" : "deactivated"} successfully`,
    });
  } catch (error) {
    next(error);
  }
};

export const softDeleteFood = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    await softDeleteFoodByFilter(
      { _id: foodId, restaurantId: restaurant._id },
      res,
    );
  } catch (error) {
    next(error);
  }
};

export const restoreFood = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    await restoreFoodByFilter(
      { _id: foodId, restaurantId: restaurant._id },
      res,
    );
  } catch (error) {
    next(error);
  }
};

export const getDeletedFoods = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    const foods = await db
      .collection<Food>("foods")
      .find({
        restaurantId: restaurant._id,
        isDeleted: true,
      })
      .sort({ updatedAt: -1 })
      .toArray();

    res.status(200).json({
      success: true,
      count: foods.length,
      foods,
    });
  } catch (error) {
    next(error);
  }
};

export const permanentlyDeleteFood = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    await permanentlyDeleteFoodByFilter(
      { _id: foodId, restaurantId: restaurant._id },
      res,
    );
  } catch (error) {
    next(error);
  }
};

export const getFoodsByMenuCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const menuCategoryId = getObjectIdParam(
      req,
      res,
      "menuCategoryId",
      "menu category",
    );
    if (!menuCategoryId) return;

    const query = parseQuery(listMenuCategoryFoodsQuerySchema, req, res);
    if (!query) return;

    const menuCategory = await db
      .collection<MenuCategory>("menuCategories")
      .findOne({
        _id: menuCategoryId,
        isActive: true,
      });

    if (!menuCategory) {
      res.status(404).json({
        success: false,
        message: "Menu category not found",
      });
      return;
    }

    const restaurant = await db.collection<Restaurant>("restaurants").findOne({
      _id: menuCategory.restaurantId,
      approvalStatus: "approved",
    });

    if (!restaurant) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    const filter: Filter<Food> = {
      menuCategoryId: menuCategory._id,
      restaurantId: restaurant._id,
      isAvailable: true,
      isDeleted: false,
      ...buildFoodSearchFilter(query.q),
    };

    await paginateFoods(res, filter, query.page, query.limit);
  } catch (error) {
    next(error);
  }
};

export const getAllFoodsForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const query = parseQuery(listAdminFoodsQuerySchema, req, res);
    if (!query) return;

    const filter: Filter<Food> = {
      ...(query.restaurantId !== undefined
        ? { restaurantId: new ObjectId(query.restaurantId) }
        : {}),
      ...(query.isAvailable !== undefined
        ? { isAvailable: query.isAvailable }
        : {}),
      ...(query.isDeleted !== undefined
        ? { isDeleted: query.isDeleted }
        : {}),
      ...buildFoodSearchFilter(query.q),
    };

    await paginateFoods(res, filter, query.page, query.limit);
  } catch (error) {
    next(error);
  }
};

export const updateFoodStatusForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    const data = parseBody(updateFoodAvailabilitySchema, req, res);
    if (!data) return;

    const result = await db.collection<Food>("foods").updateOne(
      {
        _id: foodId,
        isDeleted: false,
      },
      {
        $set: {
          isAvailable: data.isAvailable,
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Food not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Food availability updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const softDeleteFoodForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    await softDeleteFoodByFilter({ _id: foodId }, res);
  } catch (error) {
    next(error);
  }
};

export const restoreFoodForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    await restoreFoodByFilter({ _id: foodId }, res);
  } catch (error) {
    next(error);
  }
};

export const permanentlyDeleteFoodForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const foodId = getObjectIdParam(req, res, "id", "food");
    if (!foodId) return;

    await permanentlyDeleteFoodByFilter({ _id: foodId }, res);
  } catch (error) {
    next(error);
  }
};
