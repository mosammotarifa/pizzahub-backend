import { z } from "zod";

export const UPLOAD_FOLDERS = [
  "profiles",
  "restaurants",
  "foods",
  "categories",
] as const;

const uploadFolderSchema = z.enum(UPLOAD_FOLDERS);

export const createUploadSignatureSchema = z
  .object({
    folder: uploadFolderSchema.optional(),
    context: uploadFolderSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.folder === undefined ||
      data.context === undefined ||
      data.folder === data.context,
    "folder and context must match when both are provided",
  )
  .transform((data) => ({
    folder: data.folder ?? data.context ?? ("profiles" as const),
  }));

export type UploadFolder = (typeof UPLOAD_FOLDERS)[number];
export type CreateUploadSignatureInput = z.infer<
  typeof createUploadSignatureSchema
>;
