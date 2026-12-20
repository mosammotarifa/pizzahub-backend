import { Router } from "express";
import { addToCart, clearCart, getMyCart, removeCartItem, updateCartItemQuantity, validateCart } from "../controllers/cart.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

router.post(
  "/",
  authenticate,
  authorize("customer"),
  addToCart,
);
router.get(
  "/my",
  authenticate,
  authorize("customer"),
  getMyCart,
);
router.patch(
  "/item/:foodId",
  authenticate,
  authorize("customer"),
  updateCartItemQuantity,
);
router.delete(
  "/item/:foodId",
  authenticate,
  authorize("customer"),
  removeCartItem,
);
router.delete(
  "/clear",
  authenticate,
  authorize("customer"),
  clearCart,
);
router.get(
  "/validate",
  authenticate,
  authorize("customer"),
  validateCart,
);





export default router;