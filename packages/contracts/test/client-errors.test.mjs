import assert from "node:assert/strict";
import test from "node:test";
import {
  clientErrorAcceptedSchema,
  clientErrorReportSchema,
} from "../dist/index.js";

test("前端错误报告只接受限长摘要并拒绝多余字段", () => {
  const ok = clientErrorReportSchema.parse({
    kind: "render",
    message: "页面渲染失败",
    stack: "Error: x\n at a",
    route: "/m/base/classes",
    userAgent: "Mozilla/5.0",
    occurredAt: "2026-12-11T00:00:00Z",
  });
  assert.equal(ok.kind, "render");
  assert.equal(
    clientErrorReportSchema.safeParse({
      kind: "render",
      message: "超时",
      token: "secret",
    }).success,
    false,
  );
  assert.equal(
    clientErrorReportSchema.safeParse({ kind: "other", message: "x" }).success,
    false,
  );
  assert.equal(
    clientErrorReportSchema.safeParse({
      kind: "render",
      message: "x".repeat(501),
    }).success,
    false,
  );
  assert.equal(
    clientErrorReportSchema.safeParse({ kind: "window", message: "" }).success,
    false,
  );
});

test("受理响应只回记录编号与去重标记", () => {
  assert.deepEqual(
    clientErrorAcceptedSchema.parse({
      id: "019aa000-0000-7000-8000-000000000001",
      deduplicated: true,
    }).deduplicated,
    true,
  );
});
