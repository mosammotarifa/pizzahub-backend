import { Router } from "express";
import {
  createFood,
  getAllFoodsForAdmin,
  getDeletedFoods,
  getFoodById,
  getFoodsByMenuCategory,
  getFoodsByRestaurant,
  getMyFoods,
  permanentlyDeleteFood,
  permanentlyDeleteFoodForAdmin,
  restoreFood,
  restoreFoodForAdmin,
  softDeleteFood,
  softDeleteFoodForAdmin,
  updateFood,
  updateFoodAvailability,
  updateFoodStatusForAdmin,
} from "../controllers/food.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

// Restaurant owner static routes (placed before /:id so /my is reachable)
router.post("/", authenticate, authorize("restaurant"), createFood);
router.get("/my", authenticate, authorize("restaurant"), getMyFoods);
router.get("/my/deleted", authenticate, authorize("restaurant"), getDeletedFoods);

// Public scoped routes
router.get("/restaurant/:restaurantId", getFoodsByRestaurant);
router.get("/menu-category/:menuCategoryId", getFoodsByMenuCategory);

// Admin routes
router.get("/admin/all", authenticate, authorize("admin"), getAllFoodsForAdmin);
router.patch("/admin/:id/status", authenticate, authorize("admin"), updateFoodStatusForAdmin);
router.delete("/admin/:id", authenticate, authorize("admin"), softDeleteFoodForAdmin);
router.patch("/admin/:id/restore", authenticate, authorize("admin"), restoreFoodForAdmin);
router.delete("/admin/:id/permanent", authenticate, authorize("admin"), permanentlyDeleteFoodForAdmin);

// Public & owner /:id routes
router.get("/:id", getFoodById);
router.patch("/:id", authenticate, authorize("restaurant"), updateFood);
router.patch("/:id/availability", authenticate, authorize("restaurant"), updateFoodAvailability);
router.delete("/:id", authenticate, authorize("restaurant"), softDeleteFood);
router.patch("/:id/restore", authenticate, authorize("restaurant"), restoreFood);
router.delete("/:id/permanent", authenticate, authorize("restaurant"), permanentlyDeleteFood);

export default router;
