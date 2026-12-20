import { z } from "zod";
import {
  booleanQuerySchema,
  paginationQueryFields,
  phoneSchema,
} from "./common.validator.js";

const addressFields = {
  label: z
    .string()
    .trim()
    .min(2, "Label must be at least 2 characters")
    .max(30, "Label cannot exceed 30 characters"),

  recipientName: z
    .string()
    .trim()
    .min(2, "Recipient name must be at least 2 characters")
    .max(80, "Recipient name cannot exceed 80 characters"),

  phone: phoneSchema,

  street: z
    .string()
    .trim()
    .min(3, "Street must be at least 3 characters")
    .max(200, "Street cannot exceed 200 characters"),

  area: z
    .string()
    .trim()
    .min(2, "Area must be at least 2 characters")
    .max(100, "Area cannot exceed 100 characters"),

  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(100, "City cannot exceed 100 characters"),

  postalCode: z
    .string()
    .trim()
    .min(3, "Postal code must be at least 3 characters")
    .max(12, "Postal code cannot exceed 12 characters"),

  isDefault: z.boolean().optional(),
};

export const createAddressSchema = z.object(addressFields).strict();

export const updateAddressSchema = z
  .object(addressFields)
  .partial()
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one address field is required",
  );

export const listAdminAddressesQuerySchema = z.object({
  ...paginationQueryFields(),
  customerId: z.string().trim().min(1).max(100).optional(),
  isDeleted: booleanQuerySchema.optional(),
});

export type CreateAddressInput = z.infer<typeof createAddressSchema>;
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
