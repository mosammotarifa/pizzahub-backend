
import { Router } from "express";
import { createCategory, deleteCategory, getAllCategories, getAllCategoriesForAdmin, getCategoryById, permanentlyDeleteCategory, updateCategory, updateCategoryStatus } from "../controllers/category.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

router.post(
  "/",
  authenticate,
  authorize("admin"),
  createCategory,
);
router.get("/", getAllCategories);
router.get(
  "/admin/all",
  authenticate,
  authorize("admin"),
  getAllCategoriesForAdmin,
);
router.get("/:id", getCategoryById);
router.patch(
  "/:id",
  authenticate,
  authorize("admin"),
  updateCategory,
);
router.delete(
  "/:id",
  authenticate,
  authorize("admin"),
  deleteCategory,
);
router.patch(
  "/:id/status",
  authenticate,
  authorize("admin"),
  updateCategoryStatus,
);
router.delete(
  "/:id/permanent",
  authenticate,
  authorize("admin"),
  permanentlyDeleteCategory,
);
export default router;
