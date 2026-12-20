import type { Response } from "express";
import type { Filter } from "mongodb";
import { db } from "../config/db.js";
import type { Restaurant } from "../types/restaurant.types.js";

interface FindOwnerRestaurantOptions {
  requireApproved?: boolean;
}

/**
 * Finds the restaurant owned by `ownerId` (optionally requiring approval),
 * responding with 404 if no matching restaurant exists.
 */
export const findOwnerRestaurant = async (
  ownerId: string,
  res: Response,
  options: FindOwnerRestaurantOptions = {},
): Promise<Restaurant | null> => {
  const filter: Filter<Restaurant> = {
    ownerId,
    ...(options.requireApproved ? { approvalStatus: "approved" } : {}),
  };

  const restaurant = await db.collection<Restaurant>("restaurants").findOne(filter);

  if (!restaurant) {
    res.status(404).json({
      success: false,
      message: options.requireApproved
        ? "Approved restaurant not found"
        : "Restaurant not found",
    });
    return null;
  }

  return restaurant;
};
