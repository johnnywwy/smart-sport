import assert from "node:assert/strict";
import test from "node:test";
import {
  agentGrantListSchema,
  agentGrantSchema,
  createAgentGrantSchema,
  revokeAgentGrantSchema,
  updateAgentGrantSchema,
} from "../dist/index.js";

const id = "01900000-0000-7000-8000-000000000001";
const ids = {
  agent: "01900000-0000-7000-8000-000000000002",
  grant: "01900000-0000-7000-8000-000000000003",
};

test("代理商授权必须提供到期日并落在可委派权限内", () => {
  const ok = createAgentGrantSchema.parse({
    agentId: ids.agent,
    permissions: ["school:student:view", "school:class:view"],
    validTo: "2026-08-31T00:00:00+08:00",
    version: 0,
  });
  assert.equal(ok.permissions.length, 2);
  // 缺省 validTo 视为长期授权，必须被拒绝。
  assert.throws(() =>
    createAgentGrantSchema.parse({
      agentId: ids.agent,
      permissions: ["school:student:view"],
      version: 0,
    }),
  );
  // 敏感查看不在可委派清单内。
  assert.throws(() =>
    createAgentGrantSchema.parse({
      agentId: ids.agent,
      permissions: ["school:student:sensitive"],
      validTo: "2026-08-31T00:00:00+08:00",
      version: 0,
    }),
  );
  // 权限重复被拒绝。
  assert.throws(() =>
    createAgentGrantSchema.parse({
      agentId: ids.agent,
      permissions: ["school:student:view", "school:student:view"],
      validTo: "2026-08-31T00:00:00+08:00",
      version: 0,
    }),
  );
});

test("授权更新与收回都要求版本，收回必须填原因", () => {
  assert.equal(
    updateAgentGrantSchema.parse({
      permissions: ["school:teacher:view"],
      validTo: "2026-08-31T00:00:00+08:00",
      version: 1,
    }).version,
    1,
  );
  assert.equal(
    revokeAgentGrantSchema.parse({ reason: "合作结束", version: 2 }).reason,
    "合作结束",
  );
  assert.throws(() => revokeAgentGrantSchema.parse({ reason: "", version: 2 }));
});

test("授权列表返回状态与可执行动作", () => {
  const grant = agentGrantSchema.parse({
    id: ids.grant,
    schoolId: id,
    agentId: ids.agent,
    agentName: "示例代理商",
    permissions: ["school:student:view"],
    validFrom: "2026-01-01T00:00:00+08:00",
    validTo: "2026-08-31T00:00:00+08:00",
    status: "active",
    revokeReason: null,
    version: 0,
    allowedActions: ["update", "revoke"],
  });
  assert.equal(grant.status, "active");
  const list = agentGrantListSchema.parse({
    items: [grant],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  assert.equal(list.total, 1);
  assert.throws(() => agentGrantSchema.parse({ ...grant, extra: "password" }));
});
