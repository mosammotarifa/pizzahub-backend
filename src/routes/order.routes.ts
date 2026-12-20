import { Router } from "express";
import {
  cancelMyOrder,
  createOrder,
  getAllOrdersForAdmin,
  getMyOrders,
  getOrderById,
  getOrderByIdForAdmin,
  getRestaurantOrderById,
  getRestaurantOrders,
  updateOrderStatusForAdmin,
  updateRestaurantOrderStatus,
} from "../controllers/order.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

// Customer static routes
router.post("/", authenticate, authorize("customer"), createOrder);
router.get("/my", authenticate, authorize("customer"), getMyOrders);

// Restaurant routes (placed before /:id)
router.get("/restaurant/my", authenticate, authorize("restaurant"), getRestaurantOrders);
router.get("/restaurant/:id", authenticate, authorize("restaurant"), getRestaurantOrderById);
router.patch("/restaurant/:id/status", authenticate, authorize("restaurant"), updateRestaurantOrderStatus);

// Admin routes (placed before /:id)
router.get("/admin/all", authenticate, authorize("admin"), getAllOrdersForAdmin);
router.get("/admin/:id", authenticate, authorize("admin"), getOrderByIdForAdmin);
router.patch("/admin/:id/status", authenticate, authorize("admin"), updateOrderStatusForAdmin);

// Customer /:id routes
router.get("/:id", authenticate, authorize("customer"), getOrderById);
router.patch("/:id/cancel", authenticate, authorize("customer"), cancelMyOrder);

export default router;
