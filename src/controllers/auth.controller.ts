import type { Request, Response, NextFunction } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";
import { parseBody } from "../utils/request.js";
import { updateProfileSchema } from "../validators/profile.validation.js";

export const getProfile = (req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    user: req.user,
  });
};

export const updateProfile = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const data = parseBody(updateProfileSchema, req, res);
    if (!data) return;

    const updatedUser = await auth.api.updateUser({
      body: data,
      headers: fromNodeHeaders(req.headers),
    });

    res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    next(error);
  }
};
