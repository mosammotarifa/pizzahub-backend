
import type { ObjectId } from "mongodb";

export interface CartItem {
  foodId: ObjectId;

  quantity: number;

  variantName: string | null;

  unitPrice: number;
}

export interface Cart {
  _id: ObjectId;

  customerId: string;
  restaurantId: ObjectId;

  items: CartItem[];

  updatedAt: Date;
}
