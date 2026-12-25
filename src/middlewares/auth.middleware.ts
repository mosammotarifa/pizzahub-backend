
import type { Request, Response, NextFunction } from "express";
import type {} from "../types/auth.type.js";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";


export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const sessionData = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!sessionData) {
      res.status(401).json({
        success: false,
        message: "Please sign in to continue.",
      });
      return;
    }

    req.user = sessionData.user;
    req.session = sessionData.session;

    next();
  } catch (error) {
    next(error);
  }
};
