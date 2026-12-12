
import express from "express";
import dotenv from "dotenv";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./src/config/auth";
import { connectDB } from "./src/config/db";
import authRouter from "./src/routes/auth.route"

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 5000;

// Better Auth routes
app.all("/api/auth/{*any}", toNodeHandler(auth));

// Global middleware
app.use(express.json());

// API routes
app.use("/api/v1/auth", authRouter);

// Home route
app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "PizzaHub server is connected",
  });
});

// Start server
const startServer = async (): Promise<void> => {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

startServer();
