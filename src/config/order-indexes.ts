import { db } from "./db.js";

export const ensureDatabaseIndexes = async (): Promise<void> => {
  const orders = db.collection("orders");
  const payments = db.collection("payments");
  const reviews = db.collection("reviews");
  const carts = db.collection("carts");
  const restaurants = db.collection("restaurants");
  const categories = db.collection("categories");
  const menuCategories = db.collection("menuCategories");
  const foods = db.collection("foods");
  const favorites = db.collection("favorites");
  const addresses = db.collection("addresses");

  const results = await Promise.allSettled([
    // Orders
    orders.createIndex({ orderNumber: 1 }, { unique: true }),
    orders.createIndex({ customerId: 1, createdAt: -1 }),
    orders.createIndex({
      restaurantId: 1,
      orderStatus: 1,
      createdAt: -1,
    }),
    orders.createIndex({ orderStatus: 1, createdAt: -1 }),

    // Payments
    payments.createIndex({ orderId: 1 }, { unique: true }),
    payments.createIndex({ customerId: 1, createdAt: -1 }),
    payments.createIndex({ gatewayPaymentId: 1 }),
    payments.createIndex({ transactionId: 1 }),

    // Reviews
    reviews.createIndex({ orderId: 1 }, { unique: true }),
    reviews.createIndex({ restaurantId: 1, createdAt: -1 }),
    reviews.createIndex({ customerId: 1, createdAt: -1 }),

    // Carts
    carts.createIndex({ customerId: 1 }, { unique: true }),

    // Restaurants
    restaurants.createIndex({ ownerId: 1 }, { unique: true }),
    restaurants.createIndex({ slug: 1 }, { unique: true }),
    restaurants.createIndex({ approvalStatus: 1, createdAt: -1 }),
    restaurants.createIndex({ approvalStatus: 1, isOpen: 1, createdAt: -1 }),
    restaurants.createIndex({ categoryIds: 1, approvalStatus: 1 }),
    restaurants.createIndex({ "address.city": 1, approvalStatus: 1 }),

    // Global categories
    categories.createIndex({ slug: 1 }, { unique: true }),
    categories.createIndex({ isActive: 1, name: 1 }),

    // Restaurant menu categories
    menuCategories.createIndex({ restaurantId: 1, sortOrder: 1, createdAt: 1 }),
    menuCategories.createIndex({ restaurantId: 1, name: 1 }, { unique: true }),

    // Foods
    foods.createIndex({
      restaurantId: 1,
      isDeleted: 1,
      isAvailable: 1,
      createdAt: -1,
    }),
    foods.createIndex({
      menuCategoryId: 1,
      isDeleted: 1,
      isAvailable: 1,
      createdAt: -1,
    }),

    // Favorites
    favorites.createIndex({ customerId: 1, restaurantId: 1 }, { unique: true }),
    favorites.createIndex({ customerId: 1, createdAt: -1 }),

    // Addresses
    addresses.createIndex({
      customerId: 1,
      isDeleted: 1,
      isDefault: -1,
      createdAt: -1,
    }),
  ]);

  for (const result of results) {
    if (result.status === "rejected") {
      console.warn(
        "Database index creation warning (continuing startup):",
        result.reason instanceof Error ? result.reason.message : result.reason,
      );
    }
  }
};

export const ensureOrderIndexes = ensureDatabaseIndexes;
