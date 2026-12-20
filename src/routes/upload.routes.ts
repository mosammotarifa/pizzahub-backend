import { Router } from "express";
import { createUploadSignature } from "../controllers/upload.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.post("/signature", authenticate, createUploadSignature);

export default router;
