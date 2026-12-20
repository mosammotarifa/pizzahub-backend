import { Router } from "express";
import { authenticate } from "../middlewares/auth.middleware.js";
import { getProfile, updateProfile } from "../controllers/auth.controller.js";

const router = Router();

router.get("/profile", authenticate, getProfile);
router.patch("/profile", authenticate, updateProfile);

export default router;
