
import type { ObjectId } from "mongodb";

export interface Favorite {
  _id: ObjectId;

  customerId: string;
  restaurantId: ObjectId;

  createdAt: Date;
}
