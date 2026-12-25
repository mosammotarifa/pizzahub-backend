import { env } from "./src/config/env.js";
import type {} from "./src/types/auth.type.js";
import type { Server } from "node:http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./src/config/auth.js";
import { client, connectDB } from "./src/config/db.js";
import { ensureDatabaseIndexes } from "./src/config/order-indexes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./src/middlewares/error.middleware.js";
import authRouter from "./src/routes/auth.route.js";
import restaurantRouter from "./src/routes/restaurant.routes.js";
import categoryRouter from "./src/routes/category.routes.js";
import menuCategoryRouter from "./src/routes/menu-category.routes.js";
import foodRouter from "./src/routes/food.routes.js";
import addressRouter from "./src/routes/address.routes.js";
import favoriteRouter from "./src/routes/favorite.routes.js";
import cartRouter from "./src/routes/cart.route.js";
import orderRouter from "./src/routes/order.routes.js";
import paymentRouter from "./src/routes/payment.routes.js";
import reviewRouter from "./src/routes/review.routes.js";
import uploadRouter from "./src/routes/upload.routes.js";
import { stripeWebhookHandler } from "./src/controllers/payment.controller.js";

const app = express();
const PORT = env.PORT;

app.set("trust proxy", 1);

let initPromise: Promise<void> | null = null;

const ensureInitialized = async (): Promise<void> => {
  if (!initPromise) {
    initPromise = (async () => {
      await connectDB();
      await ensureDatabaseIndexes();
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }

  await initPromise;
};

const allowedOrigins = new Set([env.FRONTEND_URL, ...env.TRUSTED_ORIGINS]);

// Security headers & CORS
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin.replace(/\/+$/, ""))) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  }),
);

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: (req) =>
    `${req.baseUrl}${req.path}` === "/api/v1/payments/stripe/webhook",
  message: {
    success: false,
    message: "You're making requests too quickly. Please wait a moment and try again.",
  },
});

const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many attempts. Please wait a few minutes and try again.",
  },
});

app.use("/api", apiLimiter);
app.use("/api/auth", strictLimiter);
app.use("/api/v1/payments/stripe/create-checkout-session", strictLimiter);

// Ensure MongoDB connection & indexes before handling API requests (useful for serverless)
app.use("/api", async (_req, _res, next) => {
  try {
    await ensureInitialized();
    next();
  } catch (error) {
    next(error);
  }
});

// Better Auth routes (must be mounted before express.json)
app.all("/api/auth/{*any}", toNodeHandler(auth));

// Stripe webhook requires raw body for signature verification
app.post(
  "/api/v1/payments/stripe/webhook",
  express.raw({ type: "application/json" }),
  stripeWebhookHandler,
);

// Body parser with size limit
app.use(express.json({ limit: "100kb" }));

// API routes
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/restaurants", restaurantRouter);
app.use("/api/v1/categories", categoryRouter);
app.use("/api/v1/menu-categories", menuCategoryRouter);
app.use("/api/v1/foods", foodRouter);
app.use("/api/v1/addresses", addressRouter);
app.use("/api/v1/favorites", favoriteRouter);
app.use("/api/v1/cart", cartRouter);
app.use("/api/v1/orders", orderRouter);
app.use("/api/v1/payments", paymentRouter);
app.use("/api/v1/reviews", reviewRouter);
app.use("/api/v1/uploads", uploadRouter);

// Health / home route
app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "PizzaHub server is connected",
  });
});

// 404 & global error handlers
app.use(notFoundHandler);
app.use(errorHandler);

let server: Server | undefined;

const shutdown = async (signal: string): Promise<void> => {
  console.log(`${signal} received, shutting down gracefully...`);
  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await client.close();
    process.exit(0);
  } catch (error) {
    console.error("Error during shutdown:", error);
    process.exit(1);
  }
};

const startServer = async (): Promise<void> => {
  try {
    await ensureInitialized();

    server = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

if (!process.env.VERCEL) {
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled promise rejection:", reason);
  });
  process.on("uncaughtException", (error) => {
    console.error("Uncaught exception:", error);
    void shutdown("uncaughtException");
  });

  void startServer();
}

export default app;
