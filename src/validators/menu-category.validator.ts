import { z } from "zod";

const menuCategoryFields = {
  name: z
    .string()
    .trim()
    .min(2, "Menu category name must be at least 2 characters")
    .max(60, "Menu category name cannot exceed 60 characters"),

  description: z
    .string()
    .trim()
    .max(500, "Description cannot exceed 500 characters")
    .nullable()
    .optional(),

  sortOrder: z
    .number()
    .int("Sort order must be an integer")
    .min(0, "Sort order cannot be negative")
    .max(1000, "Sort order cannot exceed 1000"),
};

export const createMenuCategorySchema = z
  .object({
    ...menuCategoryFields,
    sortOrder: menuCategoryFields.sortOrder.default(0),
  })
  .strict();

export const updateMenuCategorySchema = z
  .object(menuCategoryFields)
  .partial()
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one menu category field is required",
  );

export const updateMenuCategoryStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export type CreateMenuCategoryInput = z.infer<typeof createMenuCategorySchema>;
export type UpdateMenuCategoryInput = z.infer<typeof updateMenuCategorySchema>;
