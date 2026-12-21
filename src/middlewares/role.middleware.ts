
import type { Request, Response, NextFunction } from "express";

type UserRole = "customer" | "restaurant" | "admin";

export const authorize = (...allowedRoles: UserRole[]) => {
  return (
    req: Request,
    res: Response,
    next: NextFunction,
  ): void => {
    // Check authentication
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Please sign in to continue.",
      });
      return;
    }
    
    // Check authorization
    if (!allowedRoles.includes(req.user.role as UserRole)) {
      res.status(403).json({
        success: false,
        message: "You don't have permission to perform this action.",
      });
      return;
    }

    next();
  };
};
