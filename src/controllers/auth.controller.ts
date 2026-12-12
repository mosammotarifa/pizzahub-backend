import type { Request, Response } from "express";

export const getProfile = (req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    user: req.user,
  });
};