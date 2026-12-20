import { z } from "zod";
import { objectIdSchema } from "./common.validator.js";

export const addFavoriteSchema = z
  .object({
    restaurantId: objectIdSchema("restaurant ID"),
  })
  .strict();

export type AddFavoriteInput = z.infer<typeof addFavoriteSchema>;
