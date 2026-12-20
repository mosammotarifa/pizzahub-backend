import type { ObjectId } from "mongodb";

export interface FoodVariant {
  name: string;
  price: number;
}

export interface Food {
  _id: ObjectId;

  restaurantId: ObjectId;
  menuCategoryId: ObjectId | null;

  name: string;
  description: string;
  images: string[];

  price: number;
  discountPrice?: number | null;
  variants: FoodVariant[];

  isAvailable: boolean;
  isDeleted: boolean;
  preparationTime: string | number;

  createdAt: Date;
  updatedAt: Date;
}
