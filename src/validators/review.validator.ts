import { z } from "zod";
import { objectIdSchema } from "./common.validator.js";

const ratingSchema = z
  .number()
  .int("Rating must be a whole number")
  .min(1, "Rating must be between 1 and 5")
  .max(5, "Rating must be between 1 and 5");

const commentSchema = z
  .string()
  .trim()
  .max(1000, "Comment cannot exceed 1000 characters")
  .nullable()
  .optional();

export const createReviewSchema = z
  .object({
    restaurantId: objectIdSchema("restaurant ID").optional(),
    orderId: objectIdSchema("order ID"),
    rating: ratingSchema,
    comment: commentSchema,
  })
  .strict();

export const updateReviewSchema = z
  .object({
    rating: ratingSchema.optional(),
    comment: commentSchema,
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one review field is required",
  );

export const listReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(50, "Limit cannot exceed 50")
    .default(10),
  rating: z.coerce
    .number()
    .int()
    .min(1, "Rating filter must be between 1 and 5")
    .max(5, "Rating filter must be between 1 and 5")
    .optional(),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;
export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;
