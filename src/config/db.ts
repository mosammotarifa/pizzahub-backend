
import { MongoClient, type ClientSession } from "mongodb";
import { env } from "./env.js";

export const client = new MongoClient(env.MONGODB_URI, {
  maxPoolSize: process.env.VERCEL ? 10 : 50,
  minPoolSize: 0,
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
});

export const db = client.db(env.DB_NAME);

let connectPromise: Promise<void> | null = null;

export const connectDB = async (): Promise<void> => {
  if (!connectPromise) {
    connectPromise = client
      .connect()
      .then(() => {
        console.log("MongoDB connected successfully");
      })
      .catch((error) => {
        connectPromise = null;
        console.error("MongoDB connection failed:", error);
        throw error;
      });
  }

  await connectPromise;
};

export const getDB = () => db;

const isStandaloneTransactionError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes("transaction numbers are only allowed on a replica set") ||
    message.includes("does not support transactions")
  );
};

let loggedStandaloneWarning = false;

/**
 * Runs a database unit of work inside a MongoDB transaction when supported by the
 * deployment (replica set / mongos), falling back to non-transactional execution on
 * standalone instances.
 */
export const runInTransaction = async <T>(
  work: (session?: ClientSession) => Promise<T>,
  onFallbackRollback?: () => Promise<void>,
): Promise<T> => {
  const session = client.startSession();
  try {
    return await session.withTransaction(async () => work(session));
  } catch (error) {
    if (!isStandaloneTransactionError(error)) {
      throw error;
    }

    if (!loggedStandaloneWarning) {
      loggedStandaloneWarning = true;
      console.warn(
        "MongoDB standalone instance detected; running multi-document write without transaction support.",
      );
    }

    try {
      return await work(undefined);
    } catch (fallbackError) {
      if (onFallbackRollback) {
        await onFallbackRollback().catch((rollbackError) => {
          console.error("Fallback rollback failed:", rollbackError);
        });
      }
      throw fallbackError;
    }
  } finally {
    await session.endSession();
  }
};
