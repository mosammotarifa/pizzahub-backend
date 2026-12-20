
import type { ObjectId } from "mongodb";

export interface FoodVariant {
  name: string;
  price: number;
}

export interface Food {
  _id: ObjectId;

  restaurantId: ObjectId;
  menuCategoryId: ObjectId;

  name: string;
  description: string;
  images: string[];

  price: number;
  variants: FoodVariant[];

  isAvailable: boolean;
  isDeleted: boolean;
  preparationTime: number;

  createdAt: Date;
  updatedAt: Date;
}
