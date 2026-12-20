import { z } from "zod";
import {
  booleanQuerySchema,
  imageUrlSchema,
  objectIdSchema,
  paginationQueryFields,
  phoneSchema,
  searchQuerySchema,
  slugSchema,
} from "./common.validator.js";

const contactSchema = z
  .object({
    phone: phoneSchema,
    email: z
      .string()
      .trim()
      .email("Invalid contact email")
      .max(254, "Email is too long"),
  })
  .strict();

const restaurantAddressSchema = z
  .object({
    street: z
      .string()
      .trim()
      .min(3, "Street must be at least 3 characters")
      .max(200, "Street cannot exceed 200 characters"),
    city: z
      .string()
      .trim()
      .min(2, "City must be at least 2 characters")
      .max(100, "City cannot exceed 100 characters"),
    area: z
      .string()
      .trim()
      .min(2, "Area must be at least 2 characters")
      .max(100, "Area cannot exceed 100 characters"),
    postalCode: z
      .string()
      .trim()
      .min(3, "Postal code must be at least 3 characters")
      .max(12, "Postal code cannot exceed 12 characters"),
  })
  .strict();

const restaurantMutableFields = {
  name: z
    .string()
    .trim()
    .min(2, "Restaurant name must be at least 2 characters")
    .max(100, "Restaurant name cannot exceed 100 characters"),

  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters")
    .max(1000, "Description cannot exceed 1000 characters"),

  logo: imageUrlSchema.nullable().optional(),
  coverImage: imageUrlSchema.nullable().optional(),

  categoryIds: z
    .array(objectIdSchema("category ID"))
    .max(20, "Cannot select more than 20 categories"),

  contact: contactSchema,
  address: restaurantAddressSchema,
};

export const createRestaurantSchema = z
  .object({
    ...restaurantMutableFields,
    slug: slugSchema,
    categoryIds: restaurantMutableFields.categoryIds.default([]),
  })
  .strict();

export const updateRestaurantSchema = z
  .object(restaurantMutableFields)
  .partial()
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one restaurant field is required",
  );

export const updateRestaurantStatusSchema = z
  .object({
    isOpen: z.boolean(),
  })
  .strict();

export const updateRestaurantApprovalSchema = z
  .object({
    approvalStatus: z.enum(["approved", "rejected", "suspended"]),
  })
  .strict();

export const listPublicRestaurantsQuerySchema = z.object({
  ...paginationQueryFields(),
  q: searchQuerySchema,
  categoryId: objectIdSchema("category ID").optional(),
  city: z.string().trim().min(1).max(100).optional(),
  isOpen: booleanQuerySchema.optional(),
});

export const listAdminRestaurantsQuerySchema = z.object({
  ...paginationQueryFields(),
  q: searchQuerySchema,
  approvalStatus: z
    .enum(["pending", "approved", "rejected", "suspended"])
    .optional(),
});

export type CreateRestaurantInput = z.infer<typeof createRestaurantSchema>;
export type UpdateRestaurantInput = z.infer<typeof updateRestaurantSchema>;
