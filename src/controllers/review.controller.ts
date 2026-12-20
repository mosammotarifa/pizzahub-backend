import type { NextFunction, Request, Response } from "express";
import { ObjectId, type Filter } from "mongodb";
import { db } from "../config/db.js";
import type { Order } from "../types/order.types.js";
import type { Restaurant } from "../types/restaurant.types.js";
import type { Review } from "../types/review.types.js";
import {
  buildPagination,
  getObjectIdParam,
  parseBody,
  parseQuery,
  requireUserId,
} from "../utils/request.js";
import {
  createReviewSchema,
  listReviewsQuerySchema,
  updateReviewSchema,
} from "../validators/review.validator.js";

const listReviews = async (
  req: Request,
  res: Response,
  baseFilter: Filter<Review>,
): Promise<{
  reviews: Array<
    Review & {
      customer: { id: string; name: string; image: string | null } | null;
    }
  >;
  pagination: ReturnType<typeof buildPagination>;
} | null> => {
  const query = parseQuery(listReviewsQuerySchema, req, res);
  if (!query) return null;

  const { page, limit, rating } = query;
  const skip = (page - 1) * limit;

  const filter: Filter<Review> = {
    ...baseFilter,
    ...(rating !== undefined ? { rating } : {}),
  };

  const reviewsCollection = db.collection<Review>("reviews");

  const [reviews, total] = await Promise.all([
    reviewsCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    reviewsCollection.countDocuments(filter),
  ]);

  const customerObjectIds = Array.from(
    new Set(reviews.map((review) => review.customerId)),
  )
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const users =
    customerObjectIds.length > 0
      ? await db
          .collection<{ _id: ObjectId; name?: string; image?: string | null }>(
            "user",
          )
          .find(
            { _id: { $in: customerObjectIds } },
            { projection: { _id: 1, name: 1, image: 1 } },
          )
          .toArray()
      : [];

  const usersById = new Map(
    users.map((user) => [
      user._id.toHexString(),
      {
        id: user._id.toHexString(),
        name: user.name ?? "Customer",
        image: user.image ?? null,
      },
    ]),
  );

  return {
    reviews: reviews.map((review) => ({
      ...review,
      customer: usersById.get(review.customerId) ?? null,
    })),
    pagination: buildPagination(total, page, limit),
  };
};

export const createReview = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const data = parseBody(createReviewSchema, req, res);
    if (!data) return;

    const orderObjectId = new ObjectId(data.orderId);

    const order = await db.collection<Order>("orders").findOne({
      _id: orderObjectId,
      customerId: userId,
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found",
      });
      return;
    }

    if (order.orderStatus !== "delivered") {
      res.status(400).json({
        success: false,
        message: "You can only review delivered orders",
      });
      return;
    }

    const reviews = db.collection<Review>("reviews");

    const existingReview = await reviews.findOne({ orderId: order._id });

    if (existingReview) {
      res.status(409).json({
        success: false,
        message: "You have already reviewed this order",
      });
      return;
    }

    const now = new Date();
    const review: Review = {
      _id: new ObjectId(),
      customerId: userId,
      restaurantId: order.restaurantId,
      orderId: order._id,
      rating: data.rating,
      comment: data.comment ?? null,
      createdAt: now,
      updatedAt: now,
    };

    await reviews.insertOne(review);

    res.status(201).json({
      success: true,
      message: "Review submitted successfully",
      review,
    });
  } catch (error) {
    next(error);
  }
};

export const getRestaurantReviews = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const restaurantId = getObjectIdParam(
      req,
      res,
      "restaurantId",
      "restaurant",
    );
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

    const [listResult, summaryRows] = await Promise.all([
      listReviews(req, res, { restaurantId }),
      db
        .collection<Review>("reviews")
        .aggregate<{ averageRating: number; totalReviews: number }>([
          { $match: { restaurantId } },
          {
            $group: {
              _id: null,
              averageRating: { $avg: "$rating" },
              totalReviews: { $sum: 1 },
            },
          },
        ])
        .toArray(),
    ]);

    if (!listResult) return;

    const summary = summaryRows[0];

    res.status(200).json({
      success: true,
      ratingSummary: {
        averageRating: summary
          ? Math.round(summary.averageRating * 10) / 10
          : 0,
        totalReviews: summary?.totalReviews ?? 0,
      },
      ...listResult,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyReviews = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const result = await listReviews(req, res, { customerId: userId });
    if (!result) return;

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMyReview = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const reviewId = getObjectIdParam(req, res, "id", "review");
    if (!reviewId) return;

    const data = parseBody(updateReviewSchema, req, res);
    if (!data) return;

    const result = await db.collection<Review>("reviews").findOneAndUpdate(
      {
        _id: reviewId,
        customerId: userId,
      },
      {
        $set: {
          ...data,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Review not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Review updated successfully",
      review: result,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteMyReview = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;

    const reviewId = getObjectIdParam(req, res, "id", "review");
    if (!reviewId) return;

    const result = await db.collection<Review>("reviews").deleteOne({
      _id: reviewId,
      customerId: userId,
    });

    if (result.deletedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Review not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Review deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const getAllReviewsForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await listReviews(req, res, {});
    if (!result) return;

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteReviewForAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const reviewId = getObjectIdParam(req, res, "id", "review");
    if (!reviewId) return;

    const result = await db.collection<Review>("reviews").deleteOne({
      _id: reviewId,
    });

    if (result.deletedCount === 0) {
      res.status(404).json({
        success: false,
        message: "Review not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Review deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};
