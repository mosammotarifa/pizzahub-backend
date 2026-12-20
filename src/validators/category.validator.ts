import { z } from "zod";
import { imageUrlSchema, slugSchema } from "./common.validator.js";

const categoryFields = {
  name: z
    .string()
    .trim()
    .min(2, "Category name must be at least 2 characters")
    .max(60, "Category name cannot exceed 60 characters"),

  slug: slugSchema,

  description: z
    .string()
    .trim()
    .max(500, "Description cannot exceed 500 characters")
    .nullable()
    .optional(),

  image: imageUrlSchema.nullable().optional(),
};

export const createCategorySchema = z
  .object({
    ...categoryFields,
    slug: slugSchema.optional(),
  })
  .strict();

export const updateCategorySchema = z
  .object(categoryFields)
  .partial()
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one category field is required",
  );

export const updateCategoryStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
