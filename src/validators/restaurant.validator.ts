import { z } from "zod";
import {
  booleanQuerySchema,
  imageUrlSchema,
  objectIdSchema,
  paginationQueryFields,
  searchQuerySchema,
  slugSchema,
} from "./common.validator.js";

const flexiblePhoneSchema = z
  .string()
  .trim()
  .min(7, "Phone number must be at least 7 characters")
  .max(30, "Phone number cannot exceed 30 characters")
  .regex(
    /^[+\d\s().-]+$/,
    "Enter a valid phone number",
  );

const contactSchema = z
  .object({
    phone: flexiblePhoneSchema,
    email: z
      .string()
      .trim()
      .email("Invalid contact email")
      .max(254, "Email is too long"),
  })
  .strict();

const restaurantAddressObjectSchema = z
  .object({
    street: z
      .string()
      .trim()
      .min(2, "Street must be at least 2 characters")
      .max(250, "Street cannot exceed 250 characters"),
    city: z
      .string()
      .trim()
      .min(2, "City must be at least 2 characters")
      .max(100, "City cannot exceed 100 characters"),
    area: z
      .string()
      .trim()
      .max(100, "Area cannot exceed 100 characters")
      .optional(),
    postalCode: z
      .string()
      .trim()
      .max(12, "Postal code cannot exceed 12 characters")
      .optional(),
  })
  .strict();

const optionalImageSchema = z.preprocess(
  (value) => (value === "" ? null : value),
  imageUrlSchema.nullable().optional(),
);

const optionalCategoryIdSchema = z.preprocess(
  (value) => (value === "" ? null : value),
  objectIdSchema("category ID").nullable().optional(),
);

const optionalEmailSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .string()
    .trim()
    .email("Invalid contact email")
    .max(254, "Email is too long")
    .optional(),
);

const optionalPhoneSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  flexiblePhoneSchema.optional(),
);

const restaurantSharedFields = {
  name: z
    .string()
    .trim()
    .min(2, "Restaurant name must be at least 2 characters")
    .max(120, "Restaurant name cannot exceed 120 characters"),

  description: z
    .string()
    .trim()
    .max(1000, "Description cannot exceed 1000 characters"),

  logo: optionalImageSchema,
  image: optionalImageSchema,
  coverImage: optionalImageSchema,

  categoryIds: z
    .array(objectIdSchema("category ID"))
    .max(20, "Cannot select more than 20 categories"),
  categoryId: optionalCategoryIdSchema,

  contact: contactSchema,
  phone: optionalPhoneSchema,
  email: optionalEmailSchema,

  address: z.union([
    restaurantAddressObjectSchema,
    z
      .string()
      .trim()
      .min(2, "Street address must be at least 2 characters")
      .max(250, "Street address cannot exceed 250 characters"),
  ]),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(100, "City cannot exceed 100 characters"),
  area: z.string().trim().max(100, "Area cannot exceed 100 characters"),
  postalCode: z
    .string()
    .trim()
    .max(12, "Postal code cannot exceed 12 characters"),

  deliveryFee: z.coerce
    .number()
    .finite("Delivery fee must be a valid number")
    .min(0, "Delivery fee cannot be negative")
    .optional(),
  minOrderAmount: z.coerce
    .number()
    .finite("Minimum order amount must be a valid number")
    .min(0, "Minimum order amount cannot be negative")
    .optional(),
  estimatedDeliveryTime: z
    .string()
    .trim()
    .max(50, "Estimated delivery time cannot exceed 50 characters")
    .optional(),
};

export const createRestaurantSchema = z
  .object({
    ...restaurantSharedFields,
    slug: slugSchema.optional(),
    description: restaurantSharedFields.description.default(""),
    categoryIds: restaurantSharedFields.categoryIds.optional(),
    contact: restaurantSharedFields.contact.optional(),
    city: restaurantSharedFields.city.optional(),
    area: restaurantSharedFields.area.optional(),
    postalCode: restaurantSharedFields.postalCode.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (typeof data.address === "string" && !data.city) {
      ctx.addIssue({
        code: "custom",
        path: ["city"],
        message: "City is required when address is a street string",
      });
    }
  });

export const updateRestaurantSchema = z
  .object({
    ...restaurantSharedFields,
    contact: contactSchema.partial().optional(),
  })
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

const approvalStatusEnum = z.preprocess(
  (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
  z.enum(["approved", "rejected", "suspended"]),
);

const adminFilterStatusEnum = z.preprocess(
  (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
  z.enum(["pending", "approved", "rejected", "suspended"]),
);

export const updateRestaurantApprovalSchema = z
  .object({
    approvalStatus: approvalStatusEnum.optional(),
    status: approvalStatusEnum.optional(),
  })
  .strict()
  .refine(
    (data) => data.approvalStatus !== undefined || data.status !== undefined,
    "approvalStatus is required",
  )
  .transform((data) => ({
    approvalStatus: (data.approvalStatus ?? data.status)!,
  }));

export const listPublicRestaurantsQuerySchema = z.object({
  ...paginationQueryFields(),
  q: searchQuerySchema,
  search: searchQuerySchema,
  categoryId: objectIdSchema("category ID").optional(),
  city: z.string().trim().min(1).max(100).optional(),
  isOpen: booleanQuerySchema.optional(),
});

export const listAdminRestaurantsQuerySchema = z.object({
  ...paginationQueryFields(),
  q: searchQuerySchema,
  search: searchQuerySchema,
  approvalStatus: adminFilterStatusEnum.optional(),
});

export type CreateRestaurantInput = z.infer<typeof createRestaurantSchema>;
export type UpdateRestaurantInput = z.infer<typeof updateRestaurantSchema>;
