import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import type { Category } from "../types/categories.types.js";
import { getObjectIdParam, parseBody } from "../utils/request.js";
import {
  createCategorySchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
} from "../validators/category.validator.js";

export const createCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const data = parseBody(createCategorySchema, req, res);
    if (!data) return;

    const categories = db.collection<Category>("categories");

    const existingCategory = await categories.findOne({ slug: data.slug });

    if (existingCategory) {
      res.status(409).json({
        success: false,
        message: "Category slug already exists",
      });
      return;
    }

    const now = new Date();
    const category: Category = {
      _id: new ObjectId(),
      name: data.name,
      slug: data.slug,
      description: data.description ?? null,
      image: data.image ?? null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    await categories.insertOne(category);

    res.status(201).json({
      success: true,
      message: "Category created successfully",
      category,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllCategories = async (
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await db
      .collection<Category>("categories")
      .find({ isActive: true })
      .sort({ name: 1 })
      .toArray();

    res.status(200).json({
      success: true,
      count: result.length,
      categories: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllCategoriesForAdmin = async (
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await db
      .collection<Category>("categories")
      .find({})
      .sort({ name: 1 })
      .toArray();

    res.status(200).json({
      success: true,
      count: result.length,
      categories: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getCategoryById = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const categoryId = getObjectIdParam(req, res, "id", "category");
    if (!categoryId) return;

    const category = await db.collection<Category>("categories").findOne({
      _id: categoryId,
      isActive: true,
    });

    if (!category) {
      res.status(404).json({
        success: false,
        message: "Category not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      category,
    });
  } catch (error) {
    next(error);
  }
};

export const updateCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const categoryId = getObjectIdParam(req, res, "id", "category");
    if (!categoryId) return;

    const data = parseBody(updateCategorySchema, req, res);
    if (!data) return;

    const categories = db.collection<Category>("categories");

    if (data.slug !== undefined) {
      const existingCategory = await categories.findOne({
        slug: data.slug,
        _id: { $ne: categoryId },
      });

      if (existingCategory) {
        res.status(409).json({
          success: false,
          message: "Category slug already exists",
        });
        return;
      }
    }

    const result = await categories.findOneAndUpdate(
      { _id: categoryId },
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
        message: "Category not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Category updated successfully",
      category: result,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const categoryId = getObjectIdParam(req, res, "id", "category");
    if (!categoryId) return;

    const result = await db.collection<Category>("categories").updateOne(
      { _id: categoryId, isActive: true },
      {
        $set: {
          isActive: false,
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Active category not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Category deactivated successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const updateCategoryStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const categoryId = getObjectIdParam(req, res, "id", "category");
    if (!categoryId) return;

    const data = parseBody(updateCategoryStatusSchema, req, res);
    if (!data) return;

    const result = await db.collection<Category>("categories").updateOne(
      { _id: categoryId },
      {
        $set: {
          isActive: data.isActive,
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Category not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: `Category ${data.isActive ? "activated" : "deactivated"} successfully`,
    });
  } catch (error) {
    next(error);
  }
};

export const permanentlyDeleteCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const categoryId = getObjectIdParam(req, res, "id", "category");
    if (!categoryId) return;

    const result = await db.collection<Category>("categories").deleteOne({
      _id: categoryId,
    });

    if (result.deletedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Category not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Category permanently deleted",
    });
  } catch (error) {
    next(error);
  }
};
