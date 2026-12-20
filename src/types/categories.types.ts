
import type { ObjectId } from "mongodb";

export interface Category {
  _id: ObjectId;

  name: string;
  slug: string;
  description: string | null;
  image: string | null;

  isActive: boolean;

  createdAt: Date;
  updatedAt: Date;
}
