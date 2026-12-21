import type { NextFunction, Request, Response } from "express";
import { APIError } from "better-auth/api";
import { MongoServerError } from "mongodb";
import Stripe from "stripe";
import { ZodError } from "zod";
import { AppError } from "../utils/errors.js";

export const notFoundHandler = (_req: Request, res: Response): void => {
  res.status(404).json({
    success: false,
    message: "We couldn't find what you were looking for.",
  });
};

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: "Please check your input",
      errors: err.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (
    err instanceof SyntaxError &&
    "status" in err &&
    err.status === 400
  ) {
    res.status(400).json({
      success: false,
      message: "Your request could not be read. Please refresh and try again.",
    });
    return;
  }

  if (err instanceof MongoServerError && err.code === 11000) {
    res.status(409).json({
      success: false,
      message: "This record already exists. Please use a different value.",
    });
    return;
  }

  if (
    err instanceof Error &&
    err.name === "BSONError"
  ) {
    res.status(400).json({
      success: false,
      message: "The selected item ID is invalid. Please refresh and try again.",
    });
    return;
  }

  if (err instanceof Stripe.errors.StripeError) {
    const statusCode =
      typeof err.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 500
        ? err.statusCode
        : 502;

    res.status(statusCode).json({
      success: false,
      message: err.message || "Payment could not be processed. Please try again.",
    });
    return;
  }

  if (err instanceof APIError) {
    const statusCode = typeof err.statusCode === "number" ? err.statusCode : 400;
    res.status(statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }

  console.error("Unhandled error:", err);

  res.status(500).json({
    success: false,
    message: "Something went wrong on our side. Please try again in a moment.",
  });
};
