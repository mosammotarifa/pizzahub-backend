import { z } from "zod";
import { objectIdSchema, paginationQueryFields } from "./common.validator.js";

export const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded",
  "cancelled",
] as const;

export const PAYMENT_METHODS = ["cod", "stripe"] as const;

const lowercasePreprocess = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : value;

export const createStripeCheckoutSessionSchema = z
  .object({
    orderId: objectIdSchema("order ID"),
  })
  .strict();

export const refundStripePaymentSchema = z
  .object({
    reason: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().trim().max(500).optional(),
    ),
  })
  .strict();

export const listPaymentsQuerySchema = z.object({
  ...paginationQueryFields(),
  status: z.preprocess(lowercasePreprocess, z.enum(PAYMENT_STATUSES)).optional(),
  method: z.preprocess(lowercasePreprocess, z.enum(PAYMENT_METHODS)).optional(),
});

export type CreateStripeCheckoutSessionInput = z.infer<
  typeof createStripeCheckoutSessionSchema
>;
export type RefundStripePaymentInput = z.infer<
  typeof refundStripePaymentSchema
>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
