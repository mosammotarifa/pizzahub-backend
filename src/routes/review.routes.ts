import { Router } from "express";
import {
  createReview,
  deleteMyReview,
  deleteReviewForAdmin,
  getAllReviewsForAdmin,
  getMyReviews,
  getRestaurantReviews,
  updateMyReview,
} from "../controllers/review.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

// Customer static & public routes (placed before /:id)
router.post("/", authenticate, authorize("customer"), createReview);
router.get("/my", authenticate, authorize("customer"), getMyReviews);
router.get("/restaurant/:restaurantId", getRestaurantReviews);

// Admin moderation routes
router.get("/admin/all", authenticate, authorize("admin"), getAllReviewsForAdmin);
router.delete("/admin/:id", authenticate, authorize("admin"), deleteReviewForAdmin);

// Customer /:id routes
router.patch("/:id", authenticate, authorize("customer"), updateMyReview);
router.delete("/:id", authenticate, authorize("customer"), deleteMyReview);

export default router;
