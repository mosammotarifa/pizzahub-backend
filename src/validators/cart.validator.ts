import { z } from "zod";
import { objectIdSchema } from "./common.validator.js";

const quantitySchema = z
  .number()
  .int("Quantity must be an integer")
  .min(1, "Quantity must be at least 1")
  .max(100, "Quantity cannot exceed 100");

const variantNameSchema = z
  .string()
  .trim()
  .min(1, "Variant name cannot be empty")
  .max(60, "Variant name cannot exceed 60 characters")
  .nullable()
  .optional();

export const addToCartSchema = z
  .object({
    restaurantId: objectIdSchema("restaurant ID").optional(),
    foodId: objectIdSchema("food ID"),
    quantity: quantitySchema,
    variantName: variantNameSchema,
  })
  .strict();

export const updateCartItemQuantitySchema = z
  .object({
    quantity: quantitySchema,
    variantName: variantNameSchema,
  })
  .strict();

export const removeCartItemSchema = z
  .object({
    variantName: variantNameSchema,
  })
  .strict();

export type AddToCartInput = z.infer<typeof addToCartSchema>;
export type UpdateCartItemQuantityInput = z.infer<
  typeof updateCartItemQuantitySchema
>;
export type RemoveCartItemInput = z.infer<typeof removeCartItemSchema>;
