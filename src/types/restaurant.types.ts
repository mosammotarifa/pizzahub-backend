import type { ObjectId } from "mongodb";

export type RestaurantApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "suspended";

export interface Restaurant {
  _id: ObjectId;
  ownerId: string;

  name: string;
  slug: string;
  description: string;

  logo: string | null;
  coverImage: string | null;

  categoryIds: ObjectId[];

  contact: {
    phone: string;
    email: string;
  };

  address: {
    street: string;
    city: string;
    area: string;
    postalCode: string;
  };

  deliveryFee?: number | null;
  minOrderAmount?: number | null;
  estimatedDeliveryTime?: string | null;

  approvalStatus: RestaurantApprovalStatus;
  isOpen: boolean;

  createdAt: Date;
  updatedAt: Date;
}
