import type { ObjectId } from "mongodb";

export interface Address {
  _id: ObjectId;

  customerId: string;

  label: string;
  recipientName: string;
  phone: string;

  street: string;
  apartment?: string | null;
  area: string;
  city: string;
  state?: string | null;
  postalCode: string;
  country?: string | null;
  instructions?: string | null;

  isDefault: boolean;
  isDeleted: boolean;

  createdAt: Date;
  updatedAt: Date;
}
