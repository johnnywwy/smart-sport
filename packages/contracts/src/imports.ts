import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  timestampSchema,
  versionSchema,
} from "./common.js";
import { fileExtensionSchema } from "./files.js";

export const importFeatureSchema = z.enum([
  "class",
  "student",
  "teacher",
  "teaching-class",
]);
export const importBatchStatusSchema = z.enum([
  "previewed",
  "importing",
  "done",
  "undoing",
  "undone",
  "failed",
]);
export const importPreviewRowSchema = z.strictObject({
  row: z.int().min(2),
  status: z.enum(["valid", "invalid", "duplicate", "skipped"]),
  values: z.record(z.string(), z.string()).default({}),
  errors: z.array(z.string()).max(20).default([]),
});
export const importPreviewSchema = z.strictObject({
  feature: importFeatureSchema,
  filename: z.string().min(1).max(255),
  extension: fileExtensionSchema,
  total: z.int().nonnegative(),
  valid: z.int().nonnegative(),
  invalid: z.int().nonnegative(),
  duplicate: z.int().nonnegative(),
  rows: z.array(importPreviewRowSchema).max(10_000),
});
export const importBatchSchema = z.strictObject({
  id: idSchema,
  no: z.string().min(1),
  feature: importFeatureSchema,
  fileId: idSchema,
  status: importBatchStatusSchema,
  total: z.int().nonnegative(),
  createdCount: z.int().nonnegative(),
  updatedCount: z.int().nonnegative(),
  skippedCount: z.int().nonnegative(),
  /** 失败行文件；生成完成前为 null，前端据此在批次详情轮询后展示下载。 */
  resultFileId: idSchema.nullable(),
  expiresAt: timestampSchema,
  version: versionSchema,
  allowedActions: z.array(z.enum(["confirm", "undo"])),
});
export const importBatchListSchema = paginatedSchema(importBatchSchema);
export const importPreviewQuerySchema = z.strictObject({
  feature: importFeatureSchema,
  fileId: idSchema,
});
export const importCapabilitiesQuerySchema = z.strictObject({
  feature: importFeatureSchema,
});
export const importCapabilitiesSchema = z.strictObject({
  canImport: z.boolean(),
});
export const importConfirmSchema = z.strictObject({
  feature: importFeatureSchema.optional(),
  fileId: idSchema.optional(),
  academicYearId: idSchema.optional(),
  semesterId: idSchema.optional(),
  version: versionSchema,
});
export const importUndoSchema = z.strictObject({ version: versionSchema });
export const importMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  /** 本批未能写入的行数，结果页据此提示并提供失败行文件。 */
  failedCount: z.int().nonnegative(),
  /** 失败行文件；没有失败行时为 null。文件归属确认身份，用文件下载接口取链接。 */
  resultFileId: idSchema.nullable(),
});
export const importSkippedRowSchema = z.strictObject({
  id: idSchema,
  reason: z.string().min(1).max(200),
});
export const importUndoResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  undoneCount: z.int().nonnegative(),
  skippedCount: z.int().nonnegative(),
  skipped: z.array(importSkippedRowSchema).max(10_000),
});
export type ImportFeature = z.infer<typeof importFeatureSchema>;
export type ImportBatchStatus = z.infer<typeof importBatchStatusSchema>;
export type ImportPreview = z.infer<typeof importPreviewSchema>;
export type ImportPreviewRow = z.infer<typeof importPreviewRowSchema>;
export type ImportBatch = z.infer<typeof importBatchSchema>;
export type ImportPreviewQuery = z.infer<typeof importPreviewQuerySchema>;
export type ImportCapabilitiesQuery = z.infer<
  typeof importCapabilitiesQuerySchema
>;
export type ImportCapabilities = z.infer<typeof importCapabilitiesSchema>;
export type ImportConfirm = z.infer<typeof importConfirmSchema>;
export type ImportUndo = z.infer<typeof importUndoSchema>;
export type ImportMutationResult = z.infer<typeof importMutationResultSchema>;
export type ImportSkippedRow = z.infer<typeof importSkippedRowSchema>;
export type ImportUndoResult = z.infer<typeof importUndoResultSchema>;
