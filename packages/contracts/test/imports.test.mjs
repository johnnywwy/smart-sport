import assert from "node:assert/strict";
import test from "node:test";
import {
  importBatchSchema,
  importCapabilitiesQuerySchema,
  importCapabilitiesSchema,
  importConfirmSchema,
  importMutationResultSchema,
  importPreviewQuerySchema,
  importPreviewSchema,
  importUndoSchema,
} from "../dist/index.js";

test("导入确认结果携带失败行计数与失败行文件", () => {
  const ok = importMutationResultSchema.parse({
    id: "01900000-0000-7000-8000-000000000001",
    version: 0,
    failedCount: 0,
    resultFileId: null,
  });
  assert.equal(ok.failedCount, 0);
  assert.equal(ok.resultFileId, null);
  assert.throws(() =>
    importMutationResultSchema.parse({
      id: "01900000-0000-7000-8000-000000000001",
      version: 0,
    }),
  );
});

test("导入能力查询只按功能返回布尔值", () => {
  const query = importCapabilitiesQuerySchema.parse({ feature: "teacher" });
  assert.equal(query.feature, "teacher");
  assert.equal(
    importCapabilitiesSchema.parse({ canImport: true }).canImport,
    true,
  );
  assert.throws(() => importCapabilitiesQuerySchema.parse({}));
  assert.throws(() =>
    importCapabilitiesSchema.parse({ canImport: true, canCreate: true }),
  );
});

test("导入预览严格表达逐行错误与重复数据", () => {
  const preview = importPreviewSchema.parse({
    feature: "student",
    filename: "学生导入.xlsx",
    extension: "xlsx",
    total: 2,
    valid: 1,
    invalid: 1,
    duplicate: 0,
    rows: [
      { row: 2, status: "valid", values: { 学号: "S001" }, errors: [] },
      {
        row: 3,
        status: "invalid",
        values: { 学号: "S002" },
        errors: ["行政班不存在"],
      },
    ],
  });
  assert.equal(preview.rows[1].errors[0], "行政班不存在");
  assert.throws(() => importPreviewQuerySchema.parse({ feature: "student" }));
});

test("导入批次确认、撤销必须携带版本且只暴露允许动作", () => {
  assert.equal(importConfirmSchema.parse({ version: 2 }).version, 2);
  assert.equal(importUndoSchema.parse({ version: 3 }).version, 3);
  const batch = importBatchSchema.parse({
    id: "01900000-0000-7000-8000-000000000001",
    no: "DR-2026-000001",
    feature: "student",
    fileId: "01900000-0000-7000-8000-000000000002",
    status: "previewed",
    total: 2,
    createdCount: 0,
    updatedCount: 0,
    skippedCount: 0,
    undoneCount: 0,
    undoSkipped: [],
    resultFileId: null,
    expiresAt: "2026-11-29T00:00:00.000Z",
    version: 0,
    allowedActions: ["confirm"],
  });
  assert.deepEqual(batch.allowedActions, ["confirm"]);
  assert.equal(batch.resultFileId, null);
  assert.equal(batch.undoneCount, 0);
  assert.deepEqual(batch.undoSkipped, []);
  assert.throws(() =>
    importBatchSchema.parse({ ...batch, filePath: "/tmp/secret.xlsx" }),
  );
});

test("成绩导入属于导入功能白名单", () => {
  const query = importCapabilitiesQuerySchema.parse({ feature: "score" });
  assert.equal(query.feature, "score");
});
