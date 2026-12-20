import { Router } from "express";
import {
  createAddress,
  deleteAddress,
  getAddressById,
  getAllAddressesForAdmin,
  getDeletedAddresses,
  getMyAddresses,
  permanentlyDeleteAddress,
  permanentlyDeleteAddressForAdmin,
  restoreAddress,
  restoreAddressForAdmin,
  setDefaultAddress,
  softDeleteAddressForAdmin,
  updateAddress,
} from "../controllers/address.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/role.middleware.js";

const router = Router();

// Customer routes
router.post("/", authenticate, authorize("customer"), createAddress);
router.get("/my", authenticate, authorize("customer"), getMyAddresses);
router.get("/my/deleted", authenticate, authorize("customer"), getDeletedAddresses);

// Admin routes (placed before /:id to avoid parameter shadowing)
router.get("/admin/all", authenticate, authorize("admin"), getAllAddressesForAdmin);
router.delete("/admin/:id", authenticate, authorize("admin"), softDeleteAddressForAdmin);
router.patch("/admin/:id/restore", authenticate, authorize("admin"), restoreAddressForAdmin);
router.delete("/admin/:id/permanent", authenticate, authorize("admin"), permanentlyDeleteAddressForAdmin);

// Customer /:id routes
router.get("/:id", authenticate, authorize("customer"), getAddressById);
router.patch("/:id", authenticate, authorize("customer"), updateAddress);
router.patch("/:id/default", authenticate, authorize("customer"), setDefaultAddress);
router.delete("/:id", authenticate, authorize("customer"), deleteAddress);
router.patch("/:id/restore", authenticate, authorize("customer"), restoreAddress);
router.delete("/:id/permanent", authenticate, authorize("customer"), permanentlyDeleteAddress);

export default router;
