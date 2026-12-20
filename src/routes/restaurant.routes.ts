import { Router } from "express";
import {
  createRestaurant,
  deleteRestaurant,
  getAllRestaurants,
  getAllRestaurantsForAdmin,
  getMyRestaurant,
  getRestaurantById,
  getRestaurantByIdForAdmin,
  updateMyRestaurant,
  updateRestaurantApproval,
  updateRestaurantStatus,
} from "../controllers/restaurant.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

// Public list & owner routes (placed before /:id)
router.post("/", authenticate, authorize("restaurant"), createRestaurant);
router.get("/", getAllRestaurants);
router.get("/my-restaurant", authenticate, authorize("restaurant"), getMyRestaurant);
router.patch("/my-restaurant", authenticate, authorize("restaurant"), updateMyRestaurant);
router.patch("/my-restaurant/status", authenticate, authorize("restaurant"), updateRestaurantStatus);

// Admin routes
router.get("/admin/all", authenticate, authorize("admin"), getAllRestaurantsForAdmin);
router.patch("/admin/:id/approval", authenticate, authorize("admin"), updateRestaurantApproval);
router.get("/admin/:id", authenticate, authorize("admin"), getRestaurantByIdForAdmin);
router.delete("/admin/:id", authenticate, authorize("admin"), deleteRestaurant);

// Public /:id route
router.get("/:id", getRestaurantById);

export default router;
