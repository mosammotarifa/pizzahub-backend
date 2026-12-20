import { Router } from "express";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";
import {
  createMenuCategory,
  getMenuCategoriesByRestaurant,
  getMyMenuCategories,
  permanentlyDeleteMenuCategory,
  updateMenuCategory,
  updateMenuCategoryStatus,
} from "../controllers/menu-category.controller.js";

const router = Router();

router.post("/", authenticate, authorize("restaurant"), createMenuCategory);
router.get("/my", authenticate, authorize("restaurant"), getMyMenuCategories);
router.get("/restaurant/:restaurantId", getMenuCategoriesByRestaurant);
router.patch("/:id", authenticate, authorize("restaurant"), updateMenuCategory);
router.patch("/:id/status", authenticate, authorize("restaurant"), updateMenuCategoryStatus);
router.delete("/:id/permanent", authenticate, authorize("restaurant"), permanentlyDeleteMenuCategory);

export default router;
