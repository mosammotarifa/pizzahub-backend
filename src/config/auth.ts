import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { client, getDB } from "../config/db.js";
import { env } from "../config/env.js";
import { createAuthMiddleware, APIError } from "better-auth/api";
import { sendTransactionalEmail } from "../utils/email.js";
import { signUpSchema } from "../validators/auth.validators.js";

const frontendOrigin = new URL(env.FRONTEND_URL).origin;
const authOrigin = new URL(env.BETTER_AUTH_URL).origin;
const isHttpsDeployment =
  env.BETTER_AUTH_URL.startsWith("https://") ||
  env.FRONTEND_URL.startsWith("https://");
const isCrossOrigin = authOrigin !== frontendOrigin;
const useCrossSiteCookies =
  isHttpsDeployment && (isCrossOrigin || Boolean(process.env.VERCEL));

const trustedOrigins = Array.from(
  new Set([
    frontendOrigin,
    authOrigin,
    "https://*.vercel.app",
    "http://localhost:*",
    "http://127.0.0.1:*",
    ...env.TRUSTED_ORIGINS,
  ]),
);

export const auth = betterAuth({
  appName: "PizzaHub",

  database: mongodbAdapter(getDB(), {
    client,
  }),

  baseURL: env.BETTER_AUTH_URL,

  secret: env.BETTER_AUTH_SECRET,

  trustedOrigins,

  ...(useCrossSiteCookies
    ? {
        advanced: {
          useSecureCookies: true,
          defaultCookieAttributes: {
            sameSite: "none" as const,
            secure: true,
            httpOnly: true,
            path: "/",
          },
        },
      }
    : {}),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION,
    sendResetPassword: async ({ user, url }) => {
      await sendTransactionalEmail({
        to: user.email,
        subject: "Reset your PizzaHub password",
        text: `Hi ${user.name},\n\nReset your PizzaHub password using this link:\n${url}\n\nIf you did not request this, you can safely ignore this email.`,
        html: `<p>Hi ${user.name},</p><p>Reset your PizzaHub password by clicking <a href="${url}">here</a>.</p><p>If you did not request this, you can safely ignore this email.</p>`,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: env.REQUIRE_EMAIL_VERIFICATION,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendTransactionalEmail({
        to: user.email,
        subject: "Verify your PizzaHub email",
        text: `Hi ${user.name},\n\nVerify your PizzaHub email address using this link:\n${url}`,
        html: `<p>Hi ${user.name},</p><p>Verify your PizzaHub email address by clicking <a href="${url}">here</a>.</p>`,
      });
    },
  },
hooks: {
  before: createAuthMiddleware(async (ctx) => {
    if (ctx.path !== "/sign-up/email") {
      return;
    }

    const result = signUpSchema.safeParse(ctx.body);

    if (!result.success) {
      throw new APIError("BAD_REQUEST", {
        message: result.error.issues[0]?.message ?? "Invalid signup data",
      });
    }

    return {
      context: {
        ...ctx,
        body: {
          ...ctx.body,
          name: result.data.name,
          email: result.data.email,
          phone: result.data.phone,
          role: result.data.role,
        },
      },
    };
  }),
},
  user: {
    additionalFields: {
      phone: {
        type: "string",
        required: true,
        input: true,
      },

      role: {
        type: ["customer", "restaurant"],
        required: false,
        defaultValue: "customer",
        input: true,
      },
    },
  },
});
