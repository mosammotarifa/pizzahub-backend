import { Router } from "express";
import {
  createStripeCheckoutSession,
  getAllPaymentsForAdmin,
  getMyPayments,
  getPaymentByOrderId,
  refundOrderPaymentForAdmin,
  verifyStripeSession,
} from "../controllers/payment.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

// Customer Stripe & payment routes
router.post(
  "/stripe/create-checkout-session",
  authenticate,
  authorize("customer"),
  createStripeCheckoutSession,
);
router.get(
  "/stripe/verify-session/:sessionId",
  authenticate,
  authorize("customer"),
  verifyStripeSession,
);
router.get("/my", authenticate, authorize("customer"), getMyPayments);
router.get(
  "/order/:orderId",
  authenticate,
  authorize("customer"),
  getPaymentByOrderId,
);

// Admin payment & refund routes
router.get("/admin/all", authenticate, authorize("admin"), getAllPaymentsForAdmin);
router.post(
  "/admin/:orderId/refund",
  authenticate,
  authorize("admin"),
  refundOrderPaymentForAdmin,
);

export default router;
