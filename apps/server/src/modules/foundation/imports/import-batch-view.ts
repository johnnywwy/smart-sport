import { type ImportBatch, importBatchSchema } from "@smart-sport/contracts";
import type { ImportBatchRow } from "./imports.repository.js";

/** 批次行 → 前端契约：只暴露进度、撤销结果与允许动作，不带内部字段。 */
export function toImportBatch(row: ImportBatchRow): ImportBatch {
  const allowed: ImportBatch["allowedActions"] = [];
  if (row.status === "done" && row.expiresAt.getTime() > Date.now())
    allowed.push("undo");
  return importBatchSchema.parse({
    id: row.id,
    no: row.no,
    feature: row.feature,
    fileId: row.fileId,
    status: row.status,
    total: row.total,
    createdCount: row.createdCount,
    updatedCount: row.updatedCount,
    skippedCount: row.skippedCount,
    undoneCount: row.undoneCount,
    undoSkipped: row.undoSkipped,
    resultFileId: row.resultFileId,
    expiresAt: row.expiresAt.toISOString(),
    version: row.version,
    allowedActions: allowed,
  });
}
