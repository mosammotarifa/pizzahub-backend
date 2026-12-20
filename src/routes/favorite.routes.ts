import { Router } from "express";
import { addFavorite, checkFavorite, getMyFavorites, removeFavorite } from "../controllers/favorite.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

router.post(
  "/",
  authenticate,
  authorize("customer"),
  addFavorite,
);
router.get(
  "/my",
  authenticate,
  authorize("customer"),
  getMyFavorites,
);
router.get(
  "/check/:restaurantId",
  authenticate,
  authorize("customer"),
  checkFavorite,
);
router.delete(
  "/:restaurantId",
  authenticate,
  authorize("customer"),
  removeFavorite,
);
export default router;