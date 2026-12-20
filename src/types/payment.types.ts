import type { ObjectId } from "mongodb";

export type PaymentMethod = "cod" | "stripe";

export type PaymentGateway = "stripe";

export type PaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "refunded"
  | "cancelled";

export interface Payment {
  _id: ObjectId;
  orderId: ObjectId;
  customerId: string;

  method: PaymentMethod;
  gateway: PaymentGateway | null;

  amount: number; // Amount in poisha
  currency: "BDT";

  status: PaymentStatus;

  transactionId: string | null;
  gatewayPaymentId: string | null;
  paidAt: Date | null;
  refundedAt?: Date | null;
  refundId?: string | null;

  createdAt: Date;
  updatedAt: Date;
}
