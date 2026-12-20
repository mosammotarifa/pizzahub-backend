import { z } from "zod";
import { imageUrlSchema, phoneSchema } from "./common.validator.js";

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name cannot exceed 80 characters")
      .optional(),

    phone: phoneSchema.optional(),

    image: imageUrlSchema.optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one profile field is required",
  );

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
