import "dotenv/config";
import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const envSchema = z.object({
  MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required"),
  DB_NAME: z.string().trim().min(1, "DB_NAME is required"),
  PORT: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int("PORT must be an integer")
      .min(1, "PORT must be between 1 and 65535")
      .max(65535, "PORT must be between 1 and 65535")
      .default(5000),
  ),
  BETTER_AUTH_URL: z
    .string()
    .trim()
    .url("BETTER_AUTH_URL must be a valid URL")
    .transform((url) => url.replace(/\/+$/, "")),
  BETTER_AUTH_SECRET: z
    .string()
    .trim()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  FRONTEND_URL: z
    .string()
    .trim()
    .url("FRONTEND_URL must be a valid URL")
    .transform((url) => url.replace(/\/+$/, "")),
  TRUSTED_ORIGINS: z.preprocess(
    (value) => {
      if (typeof value !== "string" || value.trim() === "") return [];
      return value
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean);
    },
    z.array(
      z
        .string()
        .regex(
          /^https?:\/\/[^\s/]+$/,
          "Each TRUSTED_ORIGINS entry must be a valid origin or wildcard origin (e.g. https://*.vercel.app)",
        ),
    ),
  ),
  STRIPE_SECRET_KEY: z
    .string()
    .trim()
    .min(1, "STRIPE_SECRET_KEY is required"),
  STRIPE_WEBHOOK_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).optional(),
  ),
  STRIPE_CURRENCY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() !== "" ? value.trim().toLowerCase() : undefined),
    z
      .string()
      .regex(/^[a-z]{3}$/, "STRIPE_CURRENCY must be a 3-letter ISO currency code")
      .default("usd"),
  ),
  DELIVERY_FEE: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .finite("DELIVERY_FEE must be a valid number")
      .min(0, "DELIVERY_FEE cannot be negative")
      .default(60),
  ),
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "test", "production"]).default("development"),
  ),
  REQUIRE_EMAIL_VERIFICATION: z.preprocess((value) => {
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (normalized === "true") return true;
      if (normalized === "false" || normalized === "") return false;
    } else if (value === undefined) {
      return false;
    }
    return value;
  }, z.boolean()),
  RESEND_API_KEY: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  EMAIL_FROM: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  CLOUDINARY_CLOUD_NAME: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).optional(),
  ),
  CLOUDINARY_API_KEY: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).optional(),
  ),
  CLOUDINARY_API_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).optional(),
  ),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const details = parsedEnv.error.issues
    .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");

  throw new Error(`Invalid environment configuration:\n${details}`);
}

export const env = parsedEnv.data;
