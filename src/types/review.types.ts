import type { ObjectId } from "mongodb";

export interface Review {
  _id: ObjectId;

  customerId: string;
  restaurantId: ObjectId;
  orderId: ObjectId;

  rating: number; // 1–5
  comment: string | null;

  createdAt: Date;
  updatedAt: Date;
}
