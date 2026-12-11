import type { AgentGrant } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { initialAgentGrantQuery } from "../../hooks/agent-grant-requests";
import { AgentGrantList } from "./AgentGrantList";

const base: AgentGrant = {
  id: "0193a000-0000-7000-8000-000000000001",
  schoolId: "0193a000-0000-7000-8000-0000000000aa",
  agentId: "0193a000-0000-7000-8000-0000000000bb",
  agentName: "杭州启动体育服务",
  permissions: ["school:class:view", "school:class:update"],
  validFrom: "2026-12-01T00:00:00.000Z",
  validTo: "2027-08-30T16:00:00.000Z",
  status: "active",
  revokeReason: null,
  version: 0,
  allowedActions: ["update", "revoke"],
};

const revoked: AgentGrant = {
  ...base,
  id: "0193a000-0000-7000-8000-000000000002",
  agentName: "浙江动力体育",
  status: "revoked",
  revokeReason: "合作结束",
  allowedActions: [],
};

function render(canCreate: boolean) {
  return renderToStaticMarkup(
    <AgentGrantList
      scopeKey="身份:学校"
      data={{ items: [base, revoked], total: 2, page: 1, pageSize: 20 }}
      query={initialAgentGrantQuery()}
      onQueryChange={() => {}}
      canCreate={canCreate}
      onCreate={() => {}}
      onOpen={() => {}}
    />,
  );
}

it("代理商授权列表按状态给出调整、收回与重新授权", () => {
  const html = render(true);
  expect(html).toContain("杭州启动体育服务");
  expect(html).toContain("班级管理：查看、编辑");
  expect(html).toContain("至 2027-08-31");
  expect(html).toContain("生效中");
  expect(html).toContain("已收回");
  expect(html).toContain("调整");
  expect(html).toContain("收回");
  expect(html).toContain("重新授权");
  expect(html).toContain(">授权代理商<");
});

it("无新建权限时不显示授权与重新授权入口", () => {
  const html = render(false);
  expect(html).not.toContain(">授权代理商<");
  expect(html).not.toContain(">重新授权<");
  expect(html).toContain("杭州启动体育服务");
});
