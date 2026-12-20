import { z } from "zod";
import {
  booleanQuerySchema,
  imageUrlSchema,
  objectIdSchema,
  paginationQueryFields,
  searchQuerySchema,
} from "./common.validator.js";

const foodVariantSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Variant name is required")
      .max(60, "Variant name cannot exceed 60 characters"),
    price: z
      .number()
      .finite("Variant price must be a finite number")
      .min(0, "Variant price cannot be negative"),
  })
  .strict();

const foodBaseFields = {
  menuCategoryId: objectIdSchema("menu category ID"),

  name: z
    .string()
    .trim()
    .min(2, "Food name must be at least 2 characters")
    .max(100, "Food name cannot exceed 100 characters"),

  description: z
    .string()
    .trim()
    .max(1000, "Description cannot exceed 1000 characters"),

  images: z
    .array(imageUrlSchema)
    .max(10, "Cannot attach more than 10 images"),

  price: z
    .number()
    .finite("Price must be a finite number")
    .min(0, "Price cannot be negative"),

  variants: z
    .array(foodVariantSchema)
    .max(20, "Cannot define more than 20 variants")
    .refine((variants) => {
      const seen = new Set<string>();
      for (const variant of variants) {
        const key = variant.name.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
      }
      return true;
    }, "Variant names must be unique"),

  preparationTime: z
    .number()
    .int("Preparation time must be an integer (minutes)")
    .min(0, "Preparation time cannot be negative")
    .max(300, "Preparation time cannot exceed 300 minutes"),
};

export const createFoodSchema = z
  .object({
    ...foodBaseFields,
    description: foodBaseFields.description.default(""),
    images: foodBaseFields.images.default([]),
    variants: foodBaseFields.variants.default([]),
    preparationTime: foodBaseFields.preparationTime.default(0),
  })
  .strict();

export const updateFoodSchema = z
  .object(foodBaseFields)
  .partial()
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one food field is required",
  );

export const updateFoodAvailabilitySchema = z
  .object({
    isAvailable: z.boolean(),
  })
  .strict();

export const listPublicFoodsQuerySchema = z.object({
  ...paginationQueryFields(20, 50),
  q: searchQuerySchema,
  menuCategoryId: objectIdSchema("menu category ID").optional(),
});

export const listMenuCategoryFoodsQuerySchema = z.object({
  ...paginationQueryFields(20, 50),
  q: searchQuerySchema,
});

export const listMyFoodsQuerySchema = z.object({
  ...paginationQueryFields(20, 50),
  q: searchQuerySchema,
  menuCategoryId: objectIdSchema("menu category ID").optional(),
  isAvailable: booleanQuerySchema.optional(),
});

export const listAdminFoodsQuerySchema = z.object({
  ...paginationQueryFields(20, 50),
  q: searchQuerySchema,
  restaurantId: objectIdSchema("restaurant ID").optional(),
  isAvailable: booleanQuerySchema.optional(),
  isDeleted: booleanQuerySchema.optional(),
});

export type CreateFoodInput = z.infer<typeof createFoodSchema>;
export type UpdateFoodInput = z.infer<typeof updateFoodSchema>;
