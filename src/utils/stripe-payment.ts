import { ObjectId } from "mongodb";
import type Stripe from "stripe";
import { db } from "../config/db.js";
import { stripe } from "../config/stripe.js";
import type { Order } from "../types/order.types.js";
import type { Payment } from "../types/payment.types.js";

/**
 * Idempotently marks a Stripe payment and its parent order as paid.
 */
export const markStripePaymentPaid = async (params: {
  orderId: ObjectId;
  paymentId: ObjectId;
  sessionId: string;
  transactionId: string | null;
}): Promise<boolean> => {
  const now = new Date();
  const paymentResult = await db.collection<Payment>("payments").updateOne(
    {
      _id: params.paymentId,
      orderId: params.orderId,
      method: "stripe",
      status: { $in: ["pending", "failed"] },
    },
    {
      $set: {
        gateway: "stripe",
        status: "paid",
        gatewayPaymentId: params.sessionId,
        transactionId: params.transactionId,
        paidAt: now,
        updatedAt: now,
      },
    },
  );

  if (paymentResult.modifiedCount === 1) {
    await db.collection<Order>("orders").updateOne(
      {
        _id: params.orderId,
        paymentStatus: { $in: ["pending", "failed"] },
      },
      {
        $set: {
          paymentStatus: "paid",
          updatedAt: now,
        },
      },
    );
    return true;
  }

  return false;
};

/**
 * Idempotently marks a pending payment and order as failed or cancelled.
 */
export const markPendingPaymentStatus = async (params: {
  orderId: ObjectId;
  paymentId: ObjectId;
  status: "failed" | "cancelled";
}): Promise<void> => {
  const now = new Date();
  const paymentResult = await db.collection<Payment>("payments").updateOne(
    {
      _id: params.paymentId,
      orderId: params.orderId,
      status: "pending",
    },
    {
      $set: {
        status: params.status,
        updatedAt: now,
      },
    },
  );

  if (paymentResult.modifiedCount === 1) {
    await db.collection<Order>("orders").updateOne(
      {
        _id: params.orderId,
        paymentStatus: "pending",
      },
      {
        $set: {
          paymentStatus: params.status,
          updatedAt: now,
        },
      },
    );
  }
};

/**
 * Issues a Stripe refund for a paid order and updates payment/order status to refunded.
 */
export const refundStripePayment = async (
  payment: Payment,
  reason?: Stripe.RefundCreateParams.Reason,
): Promise<Stripe.Refund> => {
  if (!payment.transactionId) {
    throw new Error("Missing Stripe payment intent ID for refund");
  }

  const refund = await stripe.refunds.create(
    {
      payment_intent: payment.transactionId,
      ...(reason ? { reason } : {}),
      metadata: {
        orderId: payment.orderId.toString(),
        paymentId: payment._id.toString(),
      },
    },
    {
      idempotencyKey: `pizzahub-refund-${payment._id.toString()}`,
    },
  );

  const now = new Date();
  await Promise.all([
    db.collection<Payment>("payments").updateOne(
      { _id: payment._id, status: "paid" },
      {
        $set: {
          status: "refunded",
          refundId: refund.id,
          refundedAt: now,
          updatedAt: now,
        },
      },
    ),
    db.collection<Order>("orders").updateOne(
      { _id: payment.orderId, paymentStatus: "paid" },
      {
        $set: {
          paymentStatus: "refunded",
          updatedAt: now,
        },
      },
    ),
  ]);

  return refund;
};

/**
 * Cancels pending payments or refunds paid Stripe orders when an order is cancelled/rejected.
 */
export const handleOrderCancellationPayment = async (
  order: Order,
): Promise<void> => {
  const payment = await db.collection<Payment>("payments").findOne({
    orderId: order._id,
  });

  if (!payment) return;

  if (payment.status === "pending") {
    if (payment.method === "stripe" && payment.gatewayPaymentId) {
      try {
        await stripe.checkout.sessions.expire(payment.gatewayPaymentId);
      } catch {
        // Session may already be expired or completed; ignore cleanup error
      }
    }

    await markPendingPaymentStatus({
      orderId: order._id,
      paymentId: payment._id,
      status: "cancelled",
    });
    return;
  }

  if (
    payment.method === "stripe" &&
    payment.status === "paid" &&
    payment.transactionId
  ) {
    await refundStripePayment(payment, "requested_by_customer");
  }
};

/**
 * Marks COD payment as paid when an order is delivered.
 */
export const markCodPaidIfApplicable = async (order: Order): Promise<void> => {
  if (order.paymentMethod !== "cod" || order.paymentStatus !== "pending") {
    return;
  }

  const now = new Date();
  await Promise.all([
    db.collection<Order>("orders").updateOne(
      { _id: order._id, paymentStatus: "pending" },
      {
        $set: {
          paymentStatus: "paid",
          updatedAt: now,
        },
      },
    ),
    db.collection<Payment>("payments").updateOne(
      { orderId: order._id, method: "cod", status: "pending" },
      {
        $set: {
          status: "paid",
          paidAt: now,
          updatedAt: now,
        },
      },
    ),
  ]);
};
