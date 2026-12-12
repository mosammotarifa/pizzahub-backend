
import { Router } from "express";
import { getProfile } from "../controllers/auth.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

// Any authenticated user
router.get("/profile", authenticate, getProfile);

// Customer-only example
router.get(
  "/customer-profile",
  authenticate,
  authorize("customer"),
  getProfile,
);

// Restaurant-only example
router.get(
  "/restaurant-profile",
  authenticate,
  authorize("restaurant"),
  getProfile,
);

// Admin-only example
router.get(
  "/admin-profile",
  authenticate,
  authorize("admin"),
  getProfile,
);

export default router;
