import assert from "node:assert/strict";
import test from "node:test";
import {
  agentGrantOverviewOptionsSchema,
  agentGrantOverviewQuerySchema,
  agentGrantOverviewSchema,
} from "../dist/index.js";

const schoolId = "01900000-0000-7000-8000-000000000001";
const agentId = "01900000-0000-7000-8000-000000000002";
const grantId = "01900000-0000-7000-8000-000000000003";

test("代理商授权总览查询只接受已声明筛选并校验标识", () => {
  const query = agentGrantOverviewQuerySchema.parse({
    page: "2",
    pageSize: "50",
    keyword: " 实验学校 ",
    status: "active",
    agentId,
    schoolId,
  });
  assert.equal(query.page, 2);
  assert.equal(query.keyword, "实验学校");
  assert.throws(() =>
    agentGrantOverviewQuerySchema.parse({ agentId: "not-a-uuid" }),
  );
  assert.throws(() =>
    agentGrantOverviewQuerySchema.parse({ status: "pending" }),
  );
  assert.throws(() => agentGrantOverviewQuerySchema.parse({ unknown: "x" }));
});

test("代理商授权总览行只读且必须带学校与代理商名称", () => {
  const row = agentGrantOverviewSchema.parse({
    id: grantId,
    schoolId,
    schoolName: "示例学校",
    agentId,
    agentName: "示例代理商",
    permissions: ["school:student:view"],
    validFrom: "2026-01-01T00:00:00+08:00",
    validTo: "2026-08-31T00:00:00+08:00",
    status: "active",
    revokeReason: null,
    version: 0,
    allowedActions: [],
  });
  assert.equal(row.schoolName, "示例学校");
  assert.deepEqual(row.allowedActions, []);
  // 总览不得伪造写动作。
  assert.throws(() =>
    agentGrantOverviewSchema.parse({ ...row, allowedActions: ["update"] }),
  );
  assert.throws(() => agentGrantOverviewSchema.parse({ ...row, extra: "x" }));
});

test("代理商授权总览能力只声明导出布尔值", () => {
  assert.deepEqual(agentGrantOverviewOptionsSchema.parse({ canExport: true }), {
    canExport: true,
  });
  assert.throws(() =>
    agentGrantOverviewOptionsSchema.parse({ canExport: "yes" }),
  );
});
