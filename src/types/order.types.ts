
import type { ObjectId } from "mongodb";
import type {
  PaymentMethod,
  PaymentStatus,
} from "./payment.types.js";
export type OrderType = "delivery" | "pickup";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "rejected";

export interface OrderItem {
  foodId: ObjectId;
  foodName: string;
  image: string | null;
  quantity: number;
  variantName: string | null;
  unitPrice: number;
  subtotal: number;
}

export interface OrderAddress {
  recipientName: string;
  phone: string;
  street: string;
  area: string;
  city: string;
}

export interface PickupLocation {
  restaurantName: string;
  address: string;
  phone: string;
}

export interface OrderPricing {
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
}

export interface Order {
  _id: ObjectId;
  orderNumber: string;

  customerId: string;
  restaurantId: ObjectId;

  items: OrderItem[];

  orderType: OrderType;

  deliveryAddress: OrderAddress | null;
  pickupLocation: PickupLocation | null;

  pricing: OrderPricing;

  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;

  notes: string | null;

  createdAt: Date;
  updatedAt: Date;
}
