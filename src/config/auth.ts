
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { client, getDB } from "../config/db.js";

const authURL = process.env.BETTER_AUTH_URL;
const authSecret = process.env.BETTER_AUTH_SECRET;
const frontendURL = process.env.FRONTEND_URL;

if (!authURL || !authSecret || !frontendURL) {
  throw new Error(
    "BETTER_AUTH_URL, BETTER_AUTH_SECRET, and FRONTEND_URL must be set",
  );
}

export const auth = betterAuth({
  appName: "PizzaHub",

  database: mongodbAdapter(getDB(), {
    client,
  }),

  baseURL: authURL,

  secret: authSecret,

  trustedOrigins: [frontendURL],

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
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
