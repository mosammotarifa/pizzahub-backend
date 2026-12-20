import type { Request, Response, NextFunction } from "express";
import { ObjectId, type Filter } from "mongodb";
import { db } from "../config/db.js";
import type { Address } from "../types/address.types.js";
import {
  buildPagination,
  getObjectIdParam,
  parseBody,
  parseQuery,
  requireUserId,
} from "../utils/request.js";
import {
  createAddressSchema,
  listAdminAddressesQuerySchema,
  updateAddressSchema,
} from "../validators/address.validator.js";

const serializeAddress = (address: Address) => ({
  ...address,
  id: address._id.toHexString(),
  userId: address.customerId,
});

const softDeleteAddressByFilter = async (
  filter: Filter<Address>,
  res: Response,
): Promise<void> => {
  const result = await db.collection<Address>("addresses").updateOne(
    { ...filter, isDeleted: false },
    {
      $set: {
        isDeleted: true,
        isDefault: false,
        updatedAt: new Date(),
      },
    },
  );

  if (result.matchedCount === 0) {
    res.status(404).json({
      success: false,
      message: "Address not found or already deleted",
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: "Address deleted successfully",
  });
};

const restoreAddressByFilter = async (
  filter: Filter<Address>,
  res: Response,
): Promise<void> => {
  const result = await db.collection<Address>("addresses").updateOne(
    { ...filter, isDeleted: true },
    {
      $set: {
        isDeleted: false,
        updatedAt: new Date(),
      },
    },
  );

  if (result.matchedCount === 0) {
    res.status(404).json({
      success: false,
      message: "Deleted address not found",
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: "Address restored successfully",
  });
};

const permanentlyDeleteAddressByFilter = async (
  filter: Filter<Address>,
  res: Response,
): Promise<void> => {
  const result = await db
    .collection<Address>("addresses")
    .deleteOne({ ...filter, isDeleted: true });

  if (result.deletedCount === 0) {
    res.status(404).json({
      success: false,
      message: "Deleted address not found",
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: "Address permanently deleted",
  });
};

export const createAddress = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(createAddressSchema, req, res);
    if (!data) return;

    const now = new Date();
    const userPhone =
      typeof (req.user as { phone?: unknown } | undefined)?.phone === "string"
        ? (req.user as { phone: string }).phone
        : "";

    const address: Address = {
      _id: new ObjectId(),
      customerId: userId,
      label: data.label ?? "Address",
      recipientName: data.recipientName ?? req.user?.name ?? "Customer",
      phone: data.phone ?? userPhone,
      street: data.street,
      ...(data.apartment !== undefined ? { apartment: data.apartment } : {}),
      area: data.area ?? data.apartment ?? "",
      city: data.city,
      ...(data.state !== undefined ? { state: data.state } : {}),
      postalCode: data.postalCode ?? "",
      ...(data.country !== undefined ? { country: data.country } : {}),
      ...(data.instructions !== undefined
        ? { instructions: data.instructions }
        : {}),
      isDefault: data.isDefault ?? false,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    };

    const addresses = db.collection<Address>("addresses");

    if (address.isDefault) {
      await addresses.updateMany(
        { customerId: userId, isDeleted: false },
        { $set: { isDefault: false } },
      );
    }

    await addresses.insertOne(address);
    const serialized = serializeAddress(address);

    res.status(201).json({
      success: true,
      message: "Address created successfully",
      address: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyAddresses = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const addresses = await db
      .collection<Address>("addresses")
      .find({ customerId: userId, isDeleted: false })
      .sort({ isDefault: -1, createdAt: -1 })
      .toArray();

    const serialized = addresses.map(serializeAddress);

    res.status(200).json({
      success: true,
      count: serialized.length,
      addresses: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const getAddressById = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    const address = await db.collection<Address>("addresses").findOne({
      _id: addressId,
      customerId: userId,
      isDeleted: false,
    });

    if (!address) {
      res.status(404).json({
        success: false,
        message: "Address not found",
      });
      return;
    }

    const serialized = serializeAddress(address);

    res.status(200).json({
      success: true,
      address: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAddress = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    const data = parseBody(updateAddressSchema, req, res);
    if (!data) return;

    const addresses = db.collection<Address>("addresses");

    const existingAddress = await addresses.findOne({
      _id: addressId,
      customerId: userId,
      isDeleted: false,
    });

    if (!existingAddress) {
      res.status(404).json({
        success: false,
        message: "Address not found",
      });
      return;
    }

    if (data.isDefault === true) {
      await addresses.updateMany(
        { customerId: userId, isDeleted: false },
        { $set: { isDefault: false } },
      );
    }

    const updated = await addresses.findOneAndUpdate(
      { _id: addressId, customerId: userId, isDeleted: false },
      {
        $set: {
          ...data,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    const serialized = updated ? serializeAddress(updated) : null;

    res.status(200).json({
      success: true,
      message: "Address updated successfully",
      address: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const setDefaultAddress = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    const addresses = db.collection<Address>("addresses");

    const address = await addresses.findOne({
      _id: addressId,
      customerId: userId,
      isDeleted: false,
    });

    if (!address) {
      res.status(404).json({
        success: false,
        message: "Address not found",
      });
      return;
    }

    await addresses.updateMany(
      { customerId: userId, isDeleted: false },
      { $set: { isDefault: false } },
    );

    const updated = await addresses.findOneAndUpdate(
      { _id: address._id, customerId: userId },
      {
        $set: {
          isDefault: true,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    const serialized = updated ? serializeAddress(updated) : null;

    res.status(200).json({
      success: true,
      message: "Default address updated successfully",
      address: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAddress = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    await softDeleteAddressByFilter({ _id: addressId, customerId: userId }, res);
  } catch (error) {
    next(error);
  }
};

export const getDeletedAddresses = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const addresses = await db
      .collection<Address>("addresses")
      .find({
        customerId: userId,
        isDeleted: true,
      })
      .sort({ updatedAt: -1 })
      .toArray();

    const serialized = addresses.map(serializeAddress);

    res.status(200).json({
      success: true,
      count: serialized.length,
      addresses: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const restoreAddress = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    await restoreAddressByFilter({ _id: addressId, customerId: userId }, res);
  } catch (error) {
    next(error);
  }
};

export const permanentlyDeleteAddress = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    await permanentlyDeleteAddressByFilter(
      { _id: addressId, customerId: userId },
      res,
    );
  } catch (error) {
    next(error);
  }
};

export const getAllAddressesForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const query = parseQuery(listAdminAddressesQuerySchema, req, res);
    if (!query) return;

    const { page, limit, customerId, isDeleted } = query;
    const skip = (page - 1) * limit;

    const filter: Filter<Address> = {
      ...(customerId !== undefined ? { customerId } : {}),
      ...(isDeleted !== undefined ? { isDeleted } : {}),
    };

    const addressesCollection = db.collection<Address>("addresses");

    const [addresses, total] = await Promise.all([
      addressesCollection
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      addressesCollection.countDocuments(filter),
    ]);

    const serialized = addresses.map(serializeAddress);
    const pagination = buildPagination(total, page, limit);

    res.status(200).json({
      success: true,
      count: serialized.length,
      addresses: serialized,
      data: serialized,
      pagination,
      meta: pagination,
    });
  } catch (error) {
    next(error);
  }
};

export const softDeleteAddressForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    await softDeleteAddressByFilter({ _id: addressId }, res);
  } catch (error) {
    next(error);
  }
};

export const restoreAddressForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    await restoreAddressByFilter({ _id: addressId }, res);
  } catch (error) {
    next(error);
  }
};

export const permanentlyDeleteAddressForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const addressId = getObjectIdParam(req, res, "id", "address");
    if (!addressId) return;

    await permanentlyDeleteAddressByFilter({ _id: addressId }, res);
  } catch (error) {
    next(error);
  }
};
