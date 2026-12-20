
import type { ObjectId } from "mongodb";

export interface Address {
  _id: ObjectId;

  customerId: string;

  label: string;
  recipientName: string;
  phone: string;

  street: string;
  area: string;
  city: string;
  postalCode: string;

  isDefault: boolean;
  isDeleted: boolean;

  createdAt: Date;
  updatedAt: Date;
}
