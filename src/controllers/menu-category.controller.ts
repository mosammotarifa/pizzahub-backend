import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import type { Food } from "../types/food.types.js";
import type { MenuCategory } from "../types/menu-category.types.js";
import type { Restaurant } from "../types/restaurant.types.js";
import {
  getObjectIdParam,
  parseBody,
  requireUserId,
} from "../utils/request.js";
import { findOwnerRestaurant } from "../utils/restaurant.js";
import {
  createMenuCategorySchema,
  updateMenuCategorySchema,
  updateMenuCategoryStatusSchema,
} from "../validators/menu-category.validator.js";

const serializeMenuCategory = (menuCategory: MenuCategory) => ({
  ...menuCategory,
  id: menuCategory._id.toHexString(),
  restaurantId: menuCategory.restaurantId.toHexString(),
});

export const createMenuCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(createMenuCategorySchema, req, res);
    if (!data) return;

    const restaurant = await findOwnerRestaurant(userId, res, {
      requireApproved: true,
    });
    if (!restaurant) return;

    const menuCategories = db.collection<MenuCategory>("menuCategories");

    const existingCategory = await menuCategories.findOne({
      restaurantId: restaurant._id,
      name: data.name,
    });

    if (existingCategory) {
      res.status(409).json({
        success: false,
        message: "You already have a menu category with this name.",
      });
      return;
    }

    const now = new Date();
    const menuCategory: MenuCategory = {
      _id: new ObjectId(),
      restaurantId: restaurant._id,
      name: data.name,
      description: data.description ?? null,
      sortOrder: data.sortOrder,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    await menuCategories.insertOne(menuCategory);
    const serialized = serializeMenuCategory(menuCategory);

    res.status(201).json({
      success: true,
      message: "Menu category created successfully",
      menuCategory: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyMenuCategories = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    const result = await db
      .collection<MenuCategory>("menuCategories")
      .find({ restaurantId: restaurant._id })
      .sort({ sortOrder: 1, createdAt: 1 })
      .toArray();

    const serialized = result.map(serializeMenuCategory);

    res.status(200).json({
      success: true,
      count: serialized.length,
      menuCategories: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMenuCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const categoryId = getObjectIdParam(req, res, "id", "menu category");
    if (!categoryId) return;

    const data = parseBody(updateMenuCategorySchema, req, res);
    if (!data) return;

    const restaurant = await findOwnerRestaurant(userId, res, {
      requireApproved: true,
    });
    if (!restaurant) return;

    const menuCategories = db.collection<MenuCategory>("menuCategories");

    if (data.name !== undefined) {
      const existingCategory = await menuCategories.findOne({
        restaurantId: restaurant._id,
        name: data.name,
        _id: { $ne: categoryId },
      });

      if (existingCategory) {
        res.status(409).json({
          success: false,
          message: "You already have another menu category with this name.",
        });
        return;
      }
    }

    const result = await menuCategories.findOneAndUpdate(
      {
        _id: categoryId,
        restaurantId: restaurant._id,
      },
      {
        $set: {
          ...data,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Menu category not found",
      });
      return;
    }

    const serialized = serializeMenuCategory(result);

    res.status(200).json({
      success: true,
      message: "Menu category updated successfully",
      menuCategory: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const getMenuCategoriesByRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const restaurantId = getObjectIdParam(req, res, "restaurantId", "restaurant");
    if (!restaurantId) return;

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

    const result = await db
      .collection<MenuCategory>("menuCategories")
      .find({
        restaurantId: restaurant._id,
        isActive: true,
      })
      .sort({ sortOrder: 1, createdAt: 1 })
      .toArray();

    const serialized = result.map(serializeMenuCategory);

    res.status(200).json({
      success: true,
      count: serialized.length,
      menuCategories: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMenuCategoryStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const categoryId = getObjectIdParam(req, res, "id", "menu category");
    if (!categoryId) return;

    const data = parseBody(updateMenuCategoryStatusSchema, req, res);
    if (!data) return;

    const restaurant = await findOwnerRestaurant(userId, res, {
      requireApproved: true,
    });
    if (!restaurant) return;

    const result = await db
      .collection<MenuCategory>("menuCategories")
      .findOneAndUpdate(
        {
          _id: categoryId,
          restaurantId: restaurant._id,
        },
        {
          $set: {
            isActive: data.isActive,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Menu category not found",
      });
      return;
    }

    const serialized = serializeMenuCategory(result);

    res.status(200).json({
      success: true,
      message: `Menu category ${data.isActive ? "activated" : "deactivated"} successfully`,
      menuCategory: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const permanentlyDeleteMenuCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const categoryId = getObjectIdParam(req, res, "id", "menu category");
    if (!categoryId) return;

    const restaurant = await findOwnerRestaurant(userId, res, {
      requireApproved: true,
    });
    if (!restaurant) return;

    const linkedFoodCount = await db.collection<Food>("foods").countDocuments({
      menuCategoryId: categoryId,
      restaurantId: restaurant._id,
      isDeleted: false,
    });

    if (linkedFoodCount > 0) {
      res.status(409).json({
        success: false,
        message:
          "Please move or delete the food items in this category before deleting it.",
      });
      return;
    }

    const result = await db.collection<MenuCategory>("menuCategories").deleteOne({
      _id: categoryId,
      restaurantId: restaurant._id,
    });

    if (result.deletedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Menu category not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Menu category permanently deleted",
    });
  } catch (error) {
    next(error);
  }
};
