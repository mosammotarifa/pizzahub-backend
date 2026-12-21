import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import type { Category } from "../types/categories.types.js";
import { buildRegexFilter, getObjectIdParam, parseBody, slugify } from "../utils/request.js";
import { slugSchema } from "../validators/common.validator.js";
import {
  createCategorySchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
} from "../validators/category.validator.js";

const serializeCategory = (category: Category) => ({
  id: category._id.toHexString(),
  ...category,
});

export const createCategory = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const data = parseBody(createCategorySchema, req, res);
    if (!data) return;

    const slugCandidate = data.slug ?? slugify(data.name).slice(0, 100);
    const parsedSlug = slugSchema.safeParse(slugCandidate);

    if (!parsedSlug.success) {
      res.status(400).json({
        success: false,
        message: "Please check your input",
        errors: [
          {
            field: "slug",
            message:
              parsedSlug.error.issues[0]?.message ??
              "Please enter a category name using letters or numbers.",
          },
        ],
      });
      return;
    }

    const slug = parsedSlug.data;
    const categories = db.collection<Category>("categories");

    const existingCategory = await categories.findOne({ slug });

    if (existingCategory) {
      res.status(409).json({
        success: false,
        message: "A category with this name already exists. Please choose another name.",
      });
      return;
    }

    const now = new Date();
    const category: Category = {
      _id: new ObjectId(),
      name: data.name,
      slug,
      description: data.description ?? null,
      image: data.image ?? null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    await categories.insertOne(category);

    const serialized = serializeCategory(category);

    res.status(201).json({
      success: true,
      message: "Category created successfully",
      category: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllCategories = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const result = await db
      .collection<Category>("categories")
      .find({
        isActive: true,
        ...(search ? { name: buildRegexFilter(search) } : {}),
      })
      .sort({ name: 1 })
      .toArray();

    const serialized = result.map(serializeCategory);

    res.status(200).json({
      success: true,
      count: serialized.length,
      categories: serialized,
      data: serialized,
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

    const serialized = result.map(serializeCategory);

    res.status(200).json({
      success: true,
      count: serialized.length,
      categories: serialized,
      data: serialized,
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

    const serialized = serializeCategory(category);

    res.status(200).json({
      success: true,
      category: serialized,
      data: serialized,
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
          message: "A category with this URL slug already exists.",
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

    const serialized = serializeCategory(result);

    res.status(200).json({
      success: true,
      message: "Category updated successfully",
      category: serialized,
      data: serialized,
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

    const result = await db
      .collection<Category>("categories")
      .findOneAndUpdate(
        { _id: categoryId },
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
        message: "Category not found",
      });
      return;
    }

    const serialized = serializeCategory(result);

    res.status(200).json({
      success: true,
      message: `Category ${data.isActive ? "activated" : "deactivated"} successfully`,
      category: serialized,
      data: serialized,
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
