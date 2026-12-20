import { z } from "zod";
import {
  objectIdSchema,
  paginationQueryFields,
  searchQuerySchema,
} from "./common.validator.js";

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

const lowercasePreprocess = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : value;

const orderTypeSchema = z.preprocess(
  lowercasePreprocess,
  z.enum(["delivery", "pickup"]),
);

const paymentMethodSchema = z.preprocess(
  lowercasePreprocess,
  z.enum(["cod", "stripe"]),
);

const orderStatusSchema = z.preprocess(
  lowercasePreprocess,
  z.enum(ORDER_STATUSES),
);

const adminOrderStatusSchema = z.preprocess(
  lowercasePreprocess,
  z.enum(ADMIN_ORDER_STATUSES),
);

const notesSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().trim().max(500, "Notes cannot exceed 500 characters").optional(),
);

const optionalAddressIdSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  objectIdSchema("address ID").optional(),
);

export const createOrderSchema = z
  .object({
    orderType: orderTypeSchema.optional(),
    deliveryType: orderTypeSchema.optional(),
    addressId: optionalAddressIdSchema,
    paymentMethod: paymentMethodSchema,
    notes: notesSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    const resolvedType = data.orderType ?? data.deliveryType;
    if (!resolvedType) {
      ctx.addIssue({
        code: "custom",
        path: ["orderType"],
        message: "Order type (delivery or pickup) is required",
      });
      return;
    }
    if (resolvedType === "delivery" && !data.addressId) {
      ctx.addIssue({
        code: "custom",
        path: ["addressId"],
        message: "Delivery address ID is required for delivery orders",
      });
    }
  })
  .transform((data) => ({
    orderType: (data.orderType ?? data.deliveryType)!,
    addressId: data.addressId,
    paymentMethod: data.paymentMethod,
    notes: data.notes,
  }));

export const updateRestaurantOrderStatusSchema = z
  .object({
    orderStatus: orderStatusSchema.optional(),
    status: orderStatusSchema.optional(),
  })
  .strict()
  .refine(
    (data) => data.orderStatus !== undefined || data.status !== undefined,
    "Order status is required",
  )
  .transform((data) => ({
    orderStatus: (data.orderStatus ?? data.status)!,
  }));

export const updateAdminOrderStatusSchema = z
  .object({
    orderStatus: adminOrderStatusSchema.optional(),
    status: adminOrderStatusSchema.optional(),
  })
  .strict()
  .refine(
    (data) => data.orderStatus !== undefined || data.status !== undefined,
    "Order status is required",
  )
  .transform((data) => ({
    orderStatus: (data.orderStatus ?? data.status)!,
  }));

export const listOrdersQuerySchema = z.object({
  ...paginationQueryFields(),
  status: orderStatusSchema.optional(),
  q: searchQuerySchema,
  search: searchQuerySchema,
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
