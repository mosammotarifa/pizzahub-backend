
import type { ObjectId } from "mongodb";

export interface MenuCategory {
  _id: ObjectId;

  restaurantId: ObjectId;

  name: string;
  description: string | null;

  sortOrder: number;
  isActive: boolean;

  createdAt: Date;
  updatedAt: Date;
}
