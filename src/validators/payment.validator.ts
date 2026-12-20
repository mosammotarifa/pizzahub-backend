import { z } from "zod";
import { objectIdSchema } from "./common.validator.js";

export const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded",
  "cancelled",
] as const;

export const createStripeCheckoutSessionSchema = z
  .object({
    orderId: objectIdSchema("order ID"),
  })
  .strict();

export const refundStripePaymentSchema = z
  .object({
    reason: z
      .enum(["duplicate", "fraudulent", "requested_by_customer"])
      .optional(),
  })
  .strict();

export const listPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(50, "Limit cannot exceed 50")
    .default(10),
  status: z.enum(PAYMENT_STATUSES).optional(),
});

export type CreateStripeCheckoutSessionInput = z.infer<
  typeof createStripeCheckoutSessionSchema
>;
export type RefundStripePaymentInput = z.infer<
  typeof refundStripePaymentSchema
>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
