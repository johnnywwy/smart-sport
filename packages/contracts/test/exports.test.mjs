import assert from "node:assert/strict";
import test from "node:test";
import {
  exportFeatureSchema,
  exportOptionsQuerySchema,
  exportOptionsSchema,
  exportRequestSchema,
  exportResultSchema,
} from "../dist/index.js";

const calendar = {
  academicYearId: "01900000-0000-7000-8000-000000000004",
  semesterId: "01900000-0000-7000-8000-000000000005",
};
const studentQuery = { ...calendar, page: 1, pageSize: 100 };

test("导出功能白名单固定为当前已接入的列表（含跳绳连麦战报）", () => {
  assert.deepEqual(exportFeatureSchema.options, [
    "student",
    "class",
    "teacher",
    "teaching-class",
    "college",
    "major",
    "score",
    "agent-grant-overview",
    "rope-pk-report",
  ]);
  assert.throws(() => exportOptionsQuerySchema.parse({ feature: "member" }));
});

test("连麦战报导出只接受 roomId 聚合查询并拒绝额外字段", () => {
  const parsed = exportRequestSchema.parse({
    feature: "rope-pk-report",
    query: { roomId: "01955635-2780-7000-8000-000000000401" },
  });
  assert.equal(parsed.feature, "rope-pk-report");
  assert.equal(parsed.query.roomId, "01955635-2780-7000-8000-000000000401");
  assert.throws(() =>
    exportRequestSchema.parse({
      feature: "rope-pk-report",
      query: {
        roomId: "01955635-2780-7000-8000-000000000401",
        studentId: "01955635-2780-7000-8000-000000000999",
      },
    }),
  );
});

test("导出能力只返回两个独立布尔值", () => {
  assert.deepEqual(
    exportOptionsSchema.parse({ canExport: true, canViewSensitive: false }),
    { canExport: true, canViewSensitive: false },
  );
  assert.throws(() => exportOptionsSchema.parse({ canExport: true }));
});

test("学生导出默认脱敏并复用列表筛选", () => {
  const request = exportRequestSchema.parse({
    feature: "student",
    query: studentQuery,
  });
  assert.equal(request.includeSensitive, false);
  assert.equal(request.feature, "student");
  assert.throws(() =>
    exportRequestSchema.parse({
      feature: "student",
      includeSensitive: false,
      query: studentQuery,
      extra: true,
    }),
  );
});

test("不含敏感动作的功能拒绝 includeSensitive 字段", () => {
  assert.throws(() =>
    exportRequestSchema.parse({
      feature: "class",
      includeSensitive: true,
      query: { ...calendar, page: 1, pageSize: 100 },
    }),
  );
  assert.equal(
    exportRequestSchema.parse({
      feature: "class",
      query: { ...calendar, page: 1, pageSize: 100 },
    }).feature,
    "class",
  );
});

test("导出结果只返回排队任务，产物在任务终态通过任务中心获取", () => {
  const parsed = exportResultSchema.parse({
    task: {
      id: "01900000-0000-7000-8000-000000000001",
      no: "RW-0001",
      type: "export",
      schoolId: "01900000-0000-7000-8000-000000000002",
      status: "queued",
      progress: 0,
      summary: {},
      resultFileId: null,
      error: null,
      cancelRequestedAt: null,
      startedAt: null,
      finishedAt: null,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
      version: 0,
      allowedActions: ["cancel"],
    },
  });
  assert.equal(parsed.task.type, "export");
  assert.equal(parsed.task.status, "queued");
  assert.throws(() => exportResultSchema.parse({ ...parsed, rowCount: 3 }));
});

test("平台授权总览导出复用总览查询且不接受敏感开关", () => {
  const request = exportRequestSchema.parse({
    feature: "agent-grant-overview",
    query: { page: 1, pageSize: 100, status: "active" },
  });
  assert.deepEqual(request.query, { page: 1, pageSize: 100, status: "active" });
  assert.throws(() =>
    exportRequestSchema.parse({
      feature: "agent-grant-overview",
      includeSensitive: true,
      query: { page: 1, pageSize: 100 },
    }),
  );
  assert.throws(() =>
    exportRequestSchema.parse({
      feature: "agent-grant-overview",
      query: { page: 1, pageSize: 100, deleted: true },
    }),
  );
});

test("成绩导出复用成绩列表筛选且不接受明文开关", () => {
  const request = exportRequestSchema.parse({
    feature: "score",
    query: {
      page: 1,
      pageSize: 20,
      academicYearId: "01900000-0000-7000-8000-000000000001",
      published: "true",
    },
  });
  assert.equal(request.feature, "score");
  assert.throws(() =>
    exportRequestSchema.parse({
      feature: "score",
      includeSensitive: true,
      query: {
        academicYearId: "01900000-0000-7000-8000-000000000001",
      },
    }),
  );
});
