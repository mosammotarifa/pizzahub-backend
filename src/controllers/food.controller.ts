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

const resolveImages = (
  images?: string[],
  image?: string | null,
): string[] | undefined => {
  if (images !== undefined) return images;
  if (image !== undefined) return image ? [image] : [];
  return undefined;
};

const hydrateFoods = async (foods: Food[]) => {
  if (foods.length === 0) return [];

  const menuCategoryIdMap = new Map<string, ObjectId>();
  const restaurantIdMap = new Map<string, ObjectId>();

  for (const food of foods) {
    if (food.menuCategoryId) {
      menuCategoryIdMap.set(
        food.menuCategoryId.toHexString(),
        food.menuCategoryId,
      );
    }
    restaurantIdMap.set(food.restaurantId.toHexString(), food.restaurantId);
  }

  const [menuCategories, restaurants] = await Promise.all([
    menuCategoryIdMap.size > 0
      ? db
          .collection<MenuCategory>("menuCategories")
          .find(
            { _id: { $in: Array.from(menuCategoryIdMap.values()) } },
            { projection: { _id: 1, name: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    restaurantIdMap.size > 0
      ? db
          .collection<Restaurant>("restaurants")
          .find(
            { _id: { $in: Array.from(restaurantIdMap.values()) } },
            { projection: { _id: 1, name: 1, isOpen: 1, "address.city": 1 } },
          )
          .toArray()
      : Promise.resolve([]),
  ]);

  const categoriesById = new Map(
    menuCategories.map((cat) => [
      cat._id.toHexString(),
      { id: cat._id.toHexString(), name: cat.name },
    ]),
  );

  const restaurantsById = new Map(
    restaurants.map((rest) => [
      rest._id.toHexString(),
      {
        id: rest._id.toHexString(),
        name: rest.name,
        isOpen: rest.isOpen,
        city: rest.address?.city ?? null,
      },
    ]),
  );

  return foods.map((food) => {
    const menuCategoryId = food.menuCategoryId
      ? food.menuCategoryId.toHexString()
      : null;
    const restaurantId = food.restaurantId.toHexString();

    return {
      ...food,
      id: food._id.toHexString(),
      restaurantId,
      menuCategoryId,
      image: food.images[0] ?? null,
      discountPrice: food.discountPrice ?? null,
      menuCategory: menuCategoryId
        ? (categoriesById.get(menuCategoryId) ?? null)
        : null,
      restaurant: restaurantsById.get(restaurantId) ?? null,
    };
  });
};

const paginateFoods = async (
  res: Response,
  filter: Filter<Food>,
  page: number,
  limit: number,
): Promise<void> => {
  const skip = (page - 1) * limit;
  const foodsCollection = db.collection<Food>("foods");

  const [rawFoods, total] = await Promise.all([
    foodsCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    foodsCollection.countDocuments(filter),
  ]);

  const foods = await hydrateFoods(rawFoods);
  const pagination = buildPagination(total, page, limit);

  res.status(200).json({
    success: true,
    count: foods.length,
    foods,
    data: foods,
    pagination,
    meta: pagination,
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
    message: "Food item moved to Trash.",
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
    message: "Food item restored to your menu.",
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
    message: "Food item permanently deleted.",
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

    let menuCategoryId: ObjectId | null = null;
    if (data.menuCategoryId) {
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

      menuCategoryId = menuCategory._id;
    }

    const images = resolveImages(
      data.images.length > 0 ? data.images : undefined,
      data.image,
    ) ?? [];

    const now = new Date();
    const food: Food = {
      _id: new ObjectId(),
      restaurantId: restaurant._id,
      menuCategoryId,
      name: data.name,
      description: data.description,
      images,
      price: data.price,
      ...(data.discountPrice !== undefined && data.discountPrice !== null
        ? { discountPrice: data.discountPrice }
        : {}),
      variants: data.variants,
      isAvailable: data.isAvailable,
      isDeleted: false,
      preparationTime: data.preparationTime,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection<Food>("foods").insertOne(food);
    const [serialized] = await hydrateFoods([food]);

    res.status(201).json({
      success: true,
      message: "Food created successfully",
      food: serialized,
      data: serialized,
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

    const searchTerm = query.q ?? query.search;
    const filter: Filter<Food> = {
      restaurantId: restaurant._id,
      isAvailable: true,
      isDeleted: false,
      ...(query.menuCategoryId !== undefined
        ? { menuCategoryId: new ObjectId(query.menuCategoryId) }
        : {}),
      ...buildFoodSearchFilter(searchTerm),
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

    const [serialized] = await hydrateFoods([food]);

    res.status(200).json({
      success: true,
      food: serialized,
      data: serialized,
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

    const searchTerm = query.q ?? query.search;
    const filter: Filter<Food> = {
      restaurantId: restaurant._id,
      isDeleted: false,
      ...(query.menuCategoryId !== undefined
        ? { menuCategoryId: new ObjectId(query.menuCategoryId) }
        : {}),
      ...(query.isAvailable !== undefined
        ? { isAvailable: query.isAvailable }
        : {}),
      ...buildFoodSearchFilter(searchTerm),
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

    const { menuCategoryId, image, images, ...restFields } = data;
    const updateData: Partial<Food> = {
      ...restFields,
      updatedAt: new Date(),
    };

    const resolvedImages = resolveImages(images, image);
    if (resolvedImages !== undefined) {
      updateData.images = resolvedImages;
    }

    if (menuCategoryId === null) {
      updateData.menuCategoryId = null;
    } else if (menuCategoryId !== undefined) {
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

    const [serialized] = await hydrateFoods([result]);

    res.status(200).json({
      success: true,
      message: "Food updated successfully",
      food: serialized,
      data: serialized,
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

    const result = await db.collection<Food>("foods").findOneAndUpdate(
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
      { returnDocument: "after" },
    );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Food not found",
      });
      return;
    }

    const [serialized] = await hydrateFoods([result]);

    res.status(200).json({
      success: true,
      message: `Food ${data.isAvailable ? "activated" : "deactivated"} successfully`,
      food: serialized,
      data: serialized,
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

    const rawFoods = await db
      .collection<Food>("foods")
      .find({
        restaurantId: restaurant._id,
        isDeleted: true,
      })
      .sort({ updatedAt: -1 })
      .toArray();

    const foods = await hydrateFoods(rawFoods);

    res.status(200).json({
      success: true,
      count: foods.length,
      foods,
      data: foods,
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

    const searchTerm = query.q ?? query.search;
    const filter: Filter<Food> = {
      menuCategoryId: menuCategory._id,
      restaurantId: restaurant._id,
      isAvailable: true,
      isDeleted: false,
      ...buildFoodSearchFilter(searchTerm),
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

    const searchTerm = query.q ?? query.search;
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
      ...buildFoodSearchFilter(searchTerm),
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

    const result = await db.collection<Food>("foods").findOneAndUpdate(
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
      { returnDocument: "after" },
    );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Food not found",
      });
      return;
    }

    const [serialized] = await hydrateFoods([result]);

    res.status(200).json({
      success: true,
      message: "Food availability updated successfully",
      food: serialized,
      data: serialized,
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
