import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import type { z } from "zod";

export const getRouteParam = (
  req: Request,
  name: string,
): string | undefined => {
  const value = req.params[name];
  return typeof value === "string" ? value : undefined;
};

/**
 * Ensures an authenticated user ID is present on the request, sending 401 otherwise.
 */
export const requireUserId = (req: Request, res: Response): string | null => {
  const userId = req.user?.id;

  if (!userId) {
    res.status(401).json({
      success: false,
      message: "Please sign in to continue.",
    });
    return null;
  }

  return userId;
};

/**
 * Validates a string value as a MongoDB ObjectId, sending 400 if invalid.
 */
export const parseObjectId = (
  value: unknown,
  res: Response,
  label: string,
): ObjectId | null => {
  if (typeof value !== "string" || !ObjectId.isValid(value)) {
    res.status(400).json({
      success: false,
      message: `We couldn't find that ${label}. Please refresh and try again.`,
    });
    return null;
  }

  return new ObjectId(value);
};

/**
 * Extracts and validates a route parameter as a MongoDB ObjectId.
 */
export const getObjectIdParam = (
  req: Request,
  res: Response,
  paramName: string,
  label: string,
): ObjectId | null => {
  return parseObjectId(getRouteParam(req, paramName), res, label);
};

const parseWithSchema = <T>(
  schema: z.ZodType<T>,
  input: unknown,
  res: Response,
): T | null => {
  const result = schema.safeParse(input);

  if (!result.success) {
    res.status(400).json({
      success: false,
      message: "Please check your input",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
    return null;
  }

  return result.data;
};

/**
 * Validates `req.body` against a Zod schema, responding with 400 on failure.
 */
export const parseBody = <T>(
  schema: z.ZodType<T>,
  req: Request,
  res: Response,
): T | null => {
  return parseWithSchema(schema, req.body ?? {}, res);
};

/**
 * Validates `req.query` against a Zod schema, responding with 400 on failure.
 */
export const parseQuery = <T>(
  schema: z.ZodType<T>,
  req: Request,
  res: Response,
): T | null => {
  return parseWithSchema(schema, req.query, res);
};

export const buildPagination = (
  total: number,
  page: number,
  limit: number,
) => ({
  total,
  page,
  limit,
  totalPages: Math.ceil(total / limit),
});

export const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const buildRegexFilter = (search: string) => ({
  $regex: escapeRegex(search),
  $options: "i",
});

export const slugify = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const getEffectiveFoodPrice = (food: {
  price: number;
  discountPrice?: number | null;
}): number =>
  typeof food.discountPrice === "number" &&
  food.discountPrice > 0 &&
  food.discountPrice < food.price
    ? food.discountPrice
    : food.price;
