import { z } from "zod";

export const objectIdSchema = (label = "ID") =>
  z.string().trim().regex(/^[a-f\d]{24}$/i, `Invalid ${label}`);

export const phoneSchema = z
  .string()
  .trim()
  .regex(
    /^\+[1-9]\d{7,14}$/,
    "Enter a valid phone number in international format",
  );

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Slug must be at least 2 characters")
  .max(100, "Slug cannot exceed 100 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug can only contain lowercase letters, numbers, and hyphens",
  );

export const imageUrlSchema = z
  .string()
  .trim()
  .url("Invalid image URL")
  .max(2048, "Image URL is too long");

export const booleanQuerySchema = z.preprocess((value) => {
  if (value === "true" || value === true) return true;
  if (value === "false" || value === false) return false;
  return value;
}, z.boolean());

export const searchQuerySchema = z
  .string()
  .trim()
  .min(1)
  .max(100, "Search query cannot exceed 100 characters")
  .optional();

export const paginationQueryFields = (defaultLimit = 10, maxLimit = 50) => ({
  page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(maxLimit, `Limit cannot exceed ${maxLimit}`)
    .default(defaultLimit),
});

export const paginationQuerySchema = z.object(paginationQueryFields());
