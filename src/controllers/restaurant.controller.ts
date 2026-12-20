import type { Request, Response, NextFunction } from "express";
import { ObjectId, type Filter } from "mongodb";
import { db } from "../config/db.js";
import type { Category } from "../types/categories.types.js";
import type { Restaurant } from "../types/restaurant.types.js";
import type { Review } from "../types/review.types.js";
import {
  buildPagination,
  buildRegexFilter,
  escapeRegex,
  getObjectIdParam,
  parseBody,
  parseQuery,
  requireUserId,
} from "../utils/request.js";
import { findOwnerRestaurant } from "../utils/restaurant.js";
import {
  createRestaurantSchema,
  listAdminRestaurantsQuerySchema,
  listPublicRestaurantsQuerySchema,
  updateRestaurantApprovalSchema,
  updateRestaurantSchema,
  updateRestaurantStatusSchema,
} from "../validators/restaurant.validator.js";

const hydrateRestaurants = async (restaurants: Restaurant[]) => {
  if (restaurants.length === 0) {
    return [];
  }

  const restaurantIds = restaurants.map((restaurant) => restaurant._id);
  const categoryIdMap = new Map<string, ObjectId>();
  for (const restaurant of restaurants) {
    for (const categoryId of restaurant.categoryIds) {
      categoryIdMap.set(categoryId.toHexString(), categoryId);
    }
  }
  const uniqueCategoryIds = Array.from(categoryIdMap.values());

  const [ratingRows, categories] = await Promise.all([
    db
      .collection<Review>("reviews")
      .aggregate<{
        _id: ObjectId;
        averageRating: number;
        totalReviews: number;
      }>([
        { $match: { restaurantId: { $in: restaurantIds } } },
        {
          $group: {
            _id: "$restaurantId",
            averageRating: { $avg: "$rating" },
            totalReviews: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    uniqueCategoryIds.length > 0
      ? db
          .collection<Category>("categories")
          .find(
            { _id: { $in: uniqueCategoryIds }, isActive: true },
            { projection: { _id: 1, name: 1, slug: 1, image: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
  ]);

  const ratingsByRestaurant = new Map(
    ratingRows.map((row) => [
      row._id.toHexString(),
      {
        averageRating: Math.round(row.averageRating * 10) / 10,
        totalReviews: row.totalReviews,
      },
    ]),
  );

  const categoriesById = new Map(
    categories.map((category) => [category._id.toHexString(), category]),
  );

  return restaurants.map((restaurant) => ({
    ...restaurant,
    categories: restaurant.categoryIds
      .map((id) => categoriesById.get(id.toHexString()))
      .filter((category): category is NonNullable<typeof category> =>
        Boolean(category),
      ),
    ratingSummary: ratingsByRestaurant.get(restaurant._id.toHexString()) ?? {
      averageRating: 0,
      totalReviews: 0,
    },
  }));
};

export const createRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(createRestaurantSchema, req, res);
    if (!data) return;

    const restaurants = db.collection<Restaurant>("restaurants");

    const [existingOwnerRestaurant, existingSlug] = await Promise.all([
      restaurants.findOne({ ownerId: userId }),
      restaurants.findOne({ slug: data.slug }),
    ]);

    if (existingOwnerRestaurant) {
      res.status(409).json({
        success: false,
        message: "You already have a registered restaurant",
      });
      return;
    }

    if (existingSlug) {
      res.status(409).json({
        success: false,
        message: "Restaurant slug already exists",
      });
      return;
    }

    const now = new Date();
    const restaurant: Restaurant = {
      _id: new ObjectId(),
      ownerId: userId,
      name: data.name,
      slug: data.slug,
      description: data.description,
      logo: data.logo ?? null,
      coverImage: data.coverImage ?? null,
      categoryIds: data.categoryIds.map((id) => new ObjectId(id)),
      contact: data.contact,
      address: data.address,
      approvalStatus: "pending",
      isOpen: false,
      createdAt: now,
      updatedAt: now,
    };

    await restaurants.insertOne(restaurant);

    res.status(201).json({
      success: true,
      message: "Restaurant submitted for approval",
      restaurant,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const restaurant = await findOwnerRestaurant(userId, res);
    if (!restaurant) return;

    res.status(200).json({
      success: true,
      restaurant,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMyRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(updateRestaurantSchema, req, res);
    if (!data) return;

    const { categoryIds, ...restFields } = data;
    const updateData: Partial<Restaurant> = {
      ...restFields,
      updatedAt: new Date(),
    };

    if (categoryIds !== undefined) {
      updateData.categoryIds = categoryIds.map((id) => new ObjectId(id));
    }

    const result = await db
      .collection<Restaurant>("restaurants")
      .findOneAndUpdate(
        { ownerId: userId },
        { $set: updateData },
        { returnDocument: "after" },
      );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Restaurant updated successfully",
      restaurant: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllRestaurants = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const query = parseQuery(listPublicRestaurantsQuerySchema, req, res);
    if (!query) return;

    const { page, limit, q, categoryId, city, isOpen } = query;
    const skip = (page - 1) * limit;

    const filter: Filter<Restaurant> = {
      approvalStatus: "approved",
      ...(categoryId !== undefined ? { categoryIds: new ObjectId(categoryId) } : {}),
      ...(city !== undefined
        ? { "address.city": { $regex: `^${escapeRegex(city)}$`, $options: "i" } }
        : {}),
      ...(isOpen !== undefined ? { isOpen } : {}),
      ...(q !== undefined
        ? {
            $or: [
              { name: buildRegexFilter(q) },
              { description: buildRegexFilter(q) },
              { "address.area": buildRegexFilter(q) },
              { "address.city": buildRegexFilter(q) },
            ],
          }
        : {}),
    };

    const restaurantsCollection = db.collection<Restaurant>("restaurants");

    const [result, total] = await Promise.all([
      restaurantsCollection
        .find(filter)
        .sort({ isOpen: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      restaurantsCollection.countDocuments(filter),
    ]);

    const restaurants = await hydrateRestaurants(result);

    res.status(200).json({
      success: true,
      count: restaurants.length,
      restaurants,
      pagination: buildPagination(total, page, limit),
    });
  } catch (error) {
    next(error);
  }
};

export const getRestaurantById = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const restaurantId = getObjectIdParam(req, res, "id", "restaurant");
    if (!restaurantId) return;

    const restaurant = await db.collection<Restaurant>("restaurants").findOne({
      _id: restaurantId,
      approvalStatus: "approved",
    });

    if (!restaurant) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    const [hydratedRestaurant] = await hydrateRestaurants([restaurant]);

    res.status(200).json({
      success: true,
      restaurant: hydratedRestaurant,
    });
  } catch (error) {
    next(error);
  }
};

export const updateRestaurantStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(updateRestaurantStatusSchema, req, res);
    if (!data) return;

    const result = await db
      .collection<Restaurant>("restaurants")
      .findOneAndUpdate(
        {
          ownerId: userId,
          approvalStatus: "approved",
        },
        {
          $set: {
            isOpen: data.isOpen,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Approved restaurant not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: `Restaurant ${data.isOpen ? "opened" : "closed"} successfully`,
      restaurant: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllRestaurantsForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const query = parseQuery(listAdminRestaurantsQuerySchema, req, res);
    if (!query) return;

    const { page, limit, q, approvalStatus } = query;
    const skip = (page - 1) * limit;

    const filter: Filter<Restaurant> = {
      ...(approvalStatus !== undefined ? { approvalStatus } : {}),
      ...(q !== undefined
        ? {
            $or: [
              { name: buildRegexFilter(q) },
              { slug: buildRegexFilter(q) },
              { "contact.email": buildRegexFilter(q) },
              { "address.city": buildRegexFilter(q) },
            ],
          }
        : {}),
    };

    const restaurantsCollection = db.collection<Restaurant>("restaurants");

    const [result, total] = await Promise.all([
      restaurantsCollection
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      restaurantsCollection.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      count: result.length,
      restaurants: result,
      pagination: buildPagination(total, page, limit),
    });
  } catch (error) {
    next(error);
  }
};

export const updateRestaurantApproval = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const restaurantId = getObjectIdParam(req, res, "id", "restaurant");
    if (!restaurantId) return;

    const data = parseBody(updateRestaurantApprovalSchema, req, res);
    if (!data) return;

    const result = await db
      .collection<Restaurant>("restaurants")
      .findOneAndUpdate(
        { _id: restaurantId },
        {
          $set: {
            approvalStatus: data.approvalStatus,
            isOpen: false,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: `Restaurant ${data.approvalStatus} successfully`,
      restaurant: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getRestaurantByIdForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const restaurantId = getObjectIdParam(req, res, "id", "restaurant");
    if (!restaurantId) return;

    const restaurant = await db.collection<Restaurant>("restaurants").findOne({
      _id: restaurantId,
    });

    if (!restaurant) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      restaurant,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const restaurantId = getObjectIdParam(req, res, "id", "restaurant");
    if (!restaurantId) return;

    const result = await db.collection<Restaurant>("restaurants").deleteOne({
      _id: restaurantId,
    });

    if (result.deletedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Restaurant deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};
