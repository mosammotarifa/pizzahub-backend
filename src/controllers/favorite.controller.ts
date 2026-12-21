import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import type { Favorite } from "../types/favorite.types.js";
import type { Restaurant } from "../types/restaurant.types.js";
import {
  getObjectIdParam,
  parseBody,
  requireUserId,
} from "../utils/request.js";
import { addFavoriteSchema } from "../validators/favorite.validator.js";

export const addFavorite = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(addFavoriteSchema, req, res);
    if (!data) return;

    const restaurantObjectId = new ObjectId(data.restaurantId);

    const restaurant = await db.collection<Restaurant>("restaurants").findOne({
      _id: restaurantObjectId,
      approvalStatus: "approved",
    });

    if (!restaurant) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    const favorites = db.collection<Favorite>("favorites");

    const existingFavorite = await favorites.findOne({
      customerId: userId,
      restaurantId: restaurant._id,
    });

    if (existingFavorite) {
      res.status(409).json({
        success: false,
        message: "This restaurant is already in your favorites.",
      });
      return;
    }

    const favorite: Favorite = {
      _id: new ObjectId(),
      customerId: userId,
      restaurantId: restaurant._id,
      createdAt: new Date(),
    };

    await favorites.insertOne(favorite);
    const serialized = {
      ...favorite,
      id: favorite._id.toHexString(),
      restaurantId: favorite.restaurantId.toHexString(),
    };

    res.status(201).json({
      success: true,
      message: "Added to your favorites!",
      favorite: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyFavorites = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const favorites = await db
      .collection<Favorite>("favorites")
      .aggregate([
        { $match: { customerId: userId } },
        {
          $lookup: {
            from: "restaurants",
            localField: "restaurantId",
            foreignField: "_id",
            as: "restaurant",
          },
        },
        { $unwind: "$restaurant" },
        {
          $match: {
            "restaurant.approvalStatus": "approved",
          },
        },
        { $sort: { createdAt: -1 } },
      ])
      .toArray();

    const serialized = favorites.map((fav) => {
      const rest = (fav as { restaurant?: Restaurant }).restaurant;
      return {
        ...fav,
        id: fav._id.toHexString(),
        restaurantId: fav.restaurantId.toHexString(),
        restaurant: rest
          ? {
              ...rest,
              id: rest._id.toHexString(),
              image: rest.logo ?? null,
              city: rest.address?.city ?? null,
              address: rest.address?.street ?? null,
              phone: rest.contact?.phone ?? null,
              email: rest.contact?.email ?? null,
            }
          : null,
      };
    });

    res.status(200).json({
      success: true,
      count: serialized.length,
      favorites: serialized,
      data: serialized,
    });
  } catch (error) {
    next(error);
  }
};

export const checkFavorite = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const restaurantId = getObjectIdParam(req, res, "restaurantId", "restaurant");
    if (!restaurantId) return;

    const favorite = await db.collection<Favorite>("favorites").findOne({
      customerId: userId,
      restaurantId,
    });

    const isFavorite = Boolean(favorite);

    res.status(200).json({
      success: true,
      isFavorite,
      data: { isFavorite },
    });
  } catch (error) {
    next(error);
  }
};

export const removeFavorite = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const restaurantId = getObjectIdParam(req, res, "restaurantId", "restaurant");
    if (!restaurantId) return;

    const result = await db.collection<Favorite>("favorites").deleteOne({
      customerId: userId,
      restaurantId,
    });

    if (result.deletedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Favorite restaurant not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Restaurant removed from favorites",
    });
  } catch (error) {
    next(error);
  }
};
