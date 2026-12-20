import { z } from "zod";
import { objectIdSchema } from "./common.validator.js";

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "rejected",
] as const;

export const ADMIN_ORDER_STATUSES = [
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "rejected",
] as const;

const paymentMethodSchema = z.enum(["cod", "stripe"]);
const notesSchema = z.string().trim().max(500, "Notes cannot exceed 500 characters").optional();

export const createOrderSchema = z.discriminatedUnion("orderType", [
  z
    .object({
      orderType: z.literal("delivery"),
      addressId: objectIdSchema("address ID"),
      paymentMethod: paymentMethodSchema,
      notes: notesSchema,
    })
    .strict(),

  z
    .object({
      orderType: z.literal("pickup"),
      paymentMethod: paymentMethodSchema,
      notes: notesSchema,
    })
    .strict(),
]);

export const updateRestaurantOrderStatusSchema = z
  .object({
    orderStatus: z.enum(ORDER_STATUSES),
  })
  .strict();

export const updateAdminOrderStatusSchema = z
  .object({
    orderStatus: z.enum(ADMIN_ORDER_STATUSES),
  })
  .strict();

export const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(50, "Limit cannot exceed 50")
    .default(10),
  status: z.enum(ORDER_STATUSES).optional(),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
