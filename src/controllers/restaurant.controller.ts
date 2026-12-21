import { randomBytes } from "node:crypto";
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
  slugify,
} from "../utils/request.js";
import { findOwnerRestaurant } from "../utils/restaurant.js";
import {
  createRestaurantSchema,
  listAdminRestaurantsQuerySchema,
  listPublicRestaurantsQuerySchema,
  updateRestaurantApprovalSchema,
  updateRestaurantSchema,
  updateRestaurantStatusSchema,
  type CreateRestaurantInput,
  type UpdateRestaurantInput,
} from "../validators/restaurant.validator.js";

const resolveCategoryIds = (
  data: Pick<CreateRestaurantInput | UpdateRestaurantInput, "categoryIds" | "categoryId">,
): ObjectId[] | undefined => {
  if (data.categoryIds !== undefined) {
    return data.categoryIds.map((id) => new ObjectId(id));
  }
  if (data.categoryId !== undefined) {
    return data.categoryId ? [new ObjectId(data.categoryId)] : [];
  }
  return undefined;
};

const hydrateRestaurants = async (
  restaurants: Restaurant[],
  options: { includeOwner?: boolean } = {},
) => {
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

  const ownerObjectIds = options.includeOwner
    ? Array.from(new Set(restaurants.map((r) => r.ownerId)))
        .filter((id) => ObjectId.isValid(id))
        .map((id) => new ObjectId(id))
    : [];

  const [ratingRows, categories, owners] = await Promise.all([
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
    ownerObjectIds.length > 0
      ? db
          .collection<{ _id: ObjectId; name?: string; email?: string }>("user")
          .find(
            { _id: { $in: ownerObjectIds } },
            { projection: { _id: 1, name: 1, email: 1 } },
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
    categories.map((category) => [
      category._id.toHexString(),
      {
        id: category._id.toHexString(),
        _id: category._id,
        name: category.name,
        slug: category.slug,
        image: category.image,
      },
    ]),
  );

  const ownersById = new Map(
    owners.map((owner) => [
      owner._id.toHexString(),
      {
        id: owner._id.toHexString(),
        name: owner.name ?? "Owner",
        email: owner.email ?? "",
      },
    ]),
  );

  return restaurants.map((restaurant) => {
    const hydratedCategories = restaurant.categoryIds
      .map((id) => categoriesById.get(id.toHexString()))
      .filter((category): category is NonNullable<typeof category> =>
        Boolean(category),
      );
    const ratingSummary = ratingsByRestaurant.get(
      restaurant._id.toHexString(),
    ) ?? {
      averageRating: 0,
      totalReviews: 0,
    };
    const primaryCategory = hydratedCategories[0] ?? null;

    return {
      ...restaurant,
      id: restaurant._id.toHexString(),
      image: restaurant.logo ?? null,
      phone: restaurant.contact.phone,
      email: restaurant.contact.email,
      address: restaurant.address.street,
      city: restaurant.address.city,
      area: restaurant.address.area,
      postalCode: restaurant.address.postalCode,
      addressDetails: restaurant.address,
      categoryId: primaryCategory?.id ?? restaurant.categoryIds[0]?.toHexString() ?? null,
      category: primaryCategory
        ? { id: primaryCategory.id, name: primaryCategory.name }
        : null,
      categories: hydratedCategories,
      averageRating: ratingSummary.averageRating,
      totalReviews: ratingSummary.totalReviews,
      ratingSummary,
      ...(options.includeOwner
        ? { owner: ownersById.get(restaurant.ownerId) ?? null }
        : {}),
    };
  });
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

    const baseSlug =
      data.slug ?? (slugify(data.name).slice(0, 90) || "restaurant");
    const candidateSlug = baseSlug.length >= 2 ? baseSlug : `${baseSlug}-hub`;

    const [existingOwnerRestaurant, existingSlug] = await Promise.all([
      restaurants.findOne({ ownerId: userId }),
      restaurants.findOne({ slug: candidateSlug }),
    ]);

    if (existingOwnerRestaurant) {
      res.status(409).json({
        success: false,
        message: "You already have a restaurant registered on this account.",
      });
      return;
    }

    if (existingSlug && data.slug !== undefined) {
      res.status(409).json({
        success: false,
        message: "That restaurant URL name is already taken. Please try another.",
      });
      return;
    }

    const slug = existingSlug
      ? `${candidateSlug}-${randomBytes(2).toString("hex")}`
      : candidateSlug;

    const resolvedAddress =
      typeof data.address === "string"
        ? {
            street: data.address,
            city: data.city ?? "",
            area: data.area ?? "",
            postalCode: data.postalCode ?? "",
          }
        : {
            street: data.address.street,
            city: data.address.city,
            area: data.address.area ?? data.area ?? "",
            postalCode: data.address.postalCode ?? data.postalCode ?? "",
          };

    const resolvedContact = {
      phone: data.contact?.phone ?? data.phone ?? "",
      email: data.contact?.email ?? data.email ?? req.user?.email ?? "",
    };

    const now = new Date();
    const restaurant: Restaurant = {
      _id: new ObjectId(),
      ownerId: userId,
      name: data.name,
      slug,
      description: data.description ?? "",
      logo: data.logo ?? data.image ?? null,
      coverImage: data.coverImage ?? null,
      categoryIds: resolveCategoryIds(data) ?? [],
      contact: resolvedContact,
      address: resolvedAddress,
      ...(data.deliveryFee !== undefined ? { deliveryFee: data.deliveryFee } : {}),
      ...(data.minOrderAmount !== undefined
        ? { minOrderAmount: data.minOrderAmount }
        : {}),
      ...(data.estimatedDeliveryTime !== undefined
        ? { estimatedDeliveryTime: data.estimatedDeliveryTime }
        : {}),
      approvalStatus: "pending",
      isOpen: false,
      createdAt: now,
      updatedAt: now,
    };

    await restaurants.insertOne(restaurant);
    const [serialized] = await hydrateRestaurants([restaurant]);

    res.status(201).json({
      success: true,
      message: "Your restaurant has been submitted for admin approval.",
      restaurant: serialized,
      data: serialized,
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

    const [serialized] = await hydrateRestaurants([restaurant]);

    res.status(200).json({
      success: true,
      restaurant: serialized,
      data: serialized,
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

    const setFields: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) setFields.name = data.name;
    if (data.description !== undefined) setFields.description = data.description;

    const resolvedLogo = data.logo !== undefined ? data.logo : data.image;
    if (resolvedLogo !== undefined) setFields.logo = resolvedLogo;
    if (data.coverImage !== undefined) setFields.coverImage = data.coverImage;

    const resolvedCategories = resolveCategoryIds(data);
    if (resolvedCategories !== undefined) {
      setFields.categoryIds = resolvedCategories;
    }

    const phone = data.contact?.phone ?? data.phone;
    const email = data.contact?.email ?? data.email;
    if (phone !== undefined) setFields["contact.phone"] = phone;
    if (email !== undefined) setFields["contact.email"] = email;

    if (typeof data.address === "string") {
      setFields["address.street"] = data.address;
    } else if (data.address !== undefined) {
      if (data.address.street !== undefined) {
        setFields["address.street"] = data.address.street;
      }
      if (data.address.city !== undefined) {
        setFields["address.city"] = data.address.city;
      }
      if (data.address.area !== undefined) {
        setFields["address.area"] = data.address.area;
      }
      if (data.address.postalCode !== undefined) {
        setFields["address.postalCode"] = data.address.postalCode;
      }
    }

    if (data.city !== undefined) setFields["address.city"] = data.city;
    if (data.area !== undefined) setFields["address.area"] = data.area;
    if (data.postalCode !== undefined) {
      setFields["address.postalCode"] = data.postalCode;
    }

    if (data.deliveryFee !== undefined) setFields.deliveryFee = data.deliveryFee;
    if (data.minOrderAmount !== undefined) {
      setFields.minOrderAmount = data.minOrderAmount;
    }
    if (data.estimatedDeliveryTime !== undefined) {
      setFields.estimatedDeliveryTime = data.estimatedDeliveryTime;
    }

    const result = await db
      .collection<Restaurant>("restaurants")
      .findOneAndUpdate(
        { ownerId: userId },
        { $set: setFields },
        { returnDocument: "after" },
      );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
      return;
    }

    const [serialized] = await hydrateRestaurants([result]);

    res.status(200).json({
      success: true,
      message: "Restaurant updated successfully",
      restaurant: serialized,
      data: serialized,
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

    const { page, limit, categoryId, city, isOpen } = query;
    const searchTerm = query.q ?? query.search;
    const skip = (page - 1) * limit;

    const filter: Filter<Restaurant> = {
      approvalStatus: "approved",
      ...(categoryId !== undefined ? { categoryIds: new ObjectId(categoryId) } : {}),
      ...(city !== undefined
        ? { "address.city": { $regex: `^${escapeRegex(city)}$`, $options: "i" } }
        : {}),
      ...(isOpen !== undefined ? { isOpen } : {}),
      ...(searchTerm !== undefined
        ? {
            $or: [
              { name: buildRegexFilter(searchTerm) },
              { description: buildRegexFilter(searchTerm) },
              { "address.area": buildRegexFilter(searchTerm) },
              { "address.city": buildRegexFilter(searchTerm) },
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
    const pagination = buildPagination(total, page, limit);

    res.status(200).json({
      success: true,
      count: restaurants.length,
      restaurants,
      data: restaurants,
      pagination,
      meta: pagination,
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
      data: hydratedRestaurant,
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
        message: "Your restaurant must be approved before you can change open status.",
      });
      return;
    }

    const [serialized] = await hydrateRestaurants([result]);

    res.status(200).json({
      success: true,
      message: `Restaurant ${data.isOpen ? "opened" : "closed"} successfully`,
      restaurant: serialized,
      data: serialized,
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

    const { page, limit, approvalStatus } = query;
    const searchTerm = query.q ?? query.search;
    const skip = (page - 1) * limit;

    const filter: Filter<Restaurant> = {
      ...(approvalStatus !== undefined ? { approvalStatus } : {}),
      ...(searchTerm !== undefined
        ? {
            $or: [
              { name: buildRegexFilter(searchTerm) },
              { slug: buildRegexFilter(searchTerm) },
              { "contact.email": buildRegexFilter(searchTerm) },
              { "address.city": buildRegexFilter(searchTerm) },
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

    const restaurants = await hydrateRestaurants(result, { includeOwner: true });
    const pagination = buildPagination(total, page, limit);

    res.status(200).json({
      success: true,
      count: restaurants.length,
      restaurants,
      data: restaurants,
      pagination,
      meta: pagination,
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

    const [serialized] = await hydrateRestaurants([result], {
      includeOwner: true,
    });

    res.status(200).json({
      success: true,
      message: `Restaurant ${data.approvalStatus} successfully`,
      restaurant: serialized,
      data: serialized,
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

    const [serialized] = await hydrateRestaurants([restaurant], {
      includeOwner: true,
    });

    res.status(200).json({
      success: true,
      restaurant: serialized,
      data: serialized,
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
