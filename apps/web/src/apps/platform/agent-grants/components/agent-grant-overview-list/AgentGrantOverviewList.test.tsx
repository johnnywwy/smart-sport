import type { AgentGrantOverview } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { initialAgentGrantOverviewQuery } from "../../agent-grant-overview-state";
import { AgentGrantOverviewList } from "./AgentGrantOverviewList";

const row: AgentGrantOverview = {
  id: "01900000-0000-7000-8000-000000000011",
  schoolId: "01900000-0000-7000-8000-000000000001",
  schoolName: "示例学校",
  agentId: "01900000-0000-7000-8000-000000000002",
  agentName: "示例代理商",
  permissions: ["school:class:view"],
  validFrom: "2026-01-01T00:00:00+08:00",
  validTo: "2026-08-31T00:00:00+08:00",
  status: "active",
  revokeReason: null,
  version: 0,
  allowedActions: [],
};

it("总览列表只展示授权信息；导出按钮只由 canExport 单独决定", () => {
  const render = (canExport: boolean) =>
    renderToStaticMarkup(
      <AgentGrantOverviewList
        scopeKey="test-overview"
        canExport={canExport}
        onExport={() => undefined}
        data={{ items: [row], total: 1, page: 1, pageSize: 20 }}
        query={initialAgentGrantOverviewQuery()}
        onQueryChange={() => undefined}
      />,
    );
  const writable = render(true);
  expect(writable).toContain("示例学校");
  expect(writable).toContain("示例代理商");
  expect(writable).toContain("生效中");
  expect(writable).not.toContain(">收回<");
  expect(writable).not.toContain(">调整<");
  expect(writable).toContain(">导出<");
  expect(render(false)).not.toContain(">导出<");
});
