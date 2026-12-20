import { z } from "zod";

export const UPLOAD_FOLDERS = [
  "profiles",
  "restaurants",
  "foods",
  "categories",
] as const;

export const createUploadSignatureSchema = z
  .object({
    folder: z.enum(UPLOAD_FOLDERS).default("profiles"),
  })
  .strict();

export type UploadFolder = (typeof UPLOAD_FOLDERS)[number];
export type CreateUploadSignatureInput = z.infer<
  typeof createUploadSignatureSchema
>;
