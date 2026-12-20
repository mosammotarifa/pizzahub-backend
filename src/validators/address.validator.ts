import { z } from "zod";
import { booleanQuerySchema, paginationQueryFields } from "./common.validator.js";

const flexibleAddressPhoneSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .string()
    .trim()
    .min(7, "Phone number must be at least 7 characters")
    .max(30, "Phone number cannot exceed 30 characters")
    .regex(/^[+\d\s().-]+$/, "Enter a valid phone number")
    .optional(),
);

const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const addressFields = {
  label: optionalTrimmedString(50),
  recipientName: optionalTrimmedString(80),
  phone: flexibleAddressPhoneSchema,

  street: z
    .string()
    .trim()
    .min(3, "Street must be at least 3 characters")
    .max(250, "Street cannot exceed 250 characters"),

  apartment: optionalTrimmedString(100),
  area: optionalTrimmedString(100),

  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(100, "City cannot exceed 100 characters"),

  state: optionalTrimmedString(100),
  postalCode: optionalTrimmedString(20),
  country: optionalTrimmedString(80),
  instructions: optionalTrimmedString(300),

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
