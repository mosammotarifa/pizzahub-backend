import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { parseBody, requireUserId } from "../utils/request.js";
import {
  createUploadSignatureSchema,
  type UploadFolder,
} from "../validators/upload.validator.js";

const ALLOWED_ROLES_BY_FOLDER: Record<
  UploadFolder,
  readonly string[]
> = {
  profiles: ["customer", "restaurant", "admin"],
  restaurants: ["restaurant", "admin"],
  foods: ["restaurant", "admin"],
  categories: ["admin"],
};

export const createUploadSignature = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(createUploadSignatureSchema, req, res);
    if (!data) return;

    const userRole = String(req.user?.role ?? "customer");
    const allowedRoles = ALLOWED_ROLES_BY_FOLDER[data.folder];

    if (!allowedRoles.includes(userRole)) {
      res.status(403).json({
        success: false,
        message: "You don't have permission to upload images here.",
      });
      return;
    }

    const cloudName = env.CLOUDINARY_CLOUD_NAME;
    const apiKey = env.CLOUDINARY_API_KEY;
    const apiSecret = env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      console.error(
        "Image upload unavailable: missing CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, or CLOUDINARY_API_SECRET.",
      );
      res.status(503).json({
        success: false,
        message:
          "Image uploads are temporarily unavailable. Please try again later.",
      });
      return;
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `pizzahub/${data.folder}`;
    const signaturePayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = createHash("sha1")
      .update(signaturePayload)
      .digest("hex");

    res.status(200).json({
      success: true,
      cloudName,
      apiKey,
      timestamp,
      folder,
      signature,
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    });
  } catch (error) {
    next(error);
  }
};
