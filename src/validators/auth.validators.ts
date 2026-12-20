import { z } from "zod";
import { phoneSchema } from "./common.validator.js";

export const signUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name cannot exceed 80 characters"),

  email: z
    .string()
    .trim()
    .email("Invalid email address")
    .max(254, "Email is too long"),

  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password cannot exceed 128 characters"),

  phone: phoneSchema,

  role: z.enum(["customer", "restaurant"]).default("customer"),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
