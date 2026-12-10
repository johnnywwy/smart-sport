import { expect, it } from "vitest";
import {
  agentGrantOverviewExportRequest,
  agentGrantOverviewPermissionSummary,
  agentGrantOverviewQueryString,
  agentGrantOverviewStatusLabel,
  initialAgentGrantOverviewQuery,
} from "./agent-grant-overview-state";

it("总览查询串只带真实关键字与状态筛选", () => {
  expect(agentGrantOverviewQueryString(initialAgentGrantOverviewQuery())).toBe(
    "page=1&pageSize=20",
  );
  expect(
    agentGrantOverviewQueryString({
      ...initialAgentGrantOverviewQuery(),
      page: 3,
      keyword: "实验学校",
      filters: { status: "expired" },
    }),
  ).toBe(
    "page=3&pageSize=20&keyword=%E5%AE%9E%E9%AA%8C%E5%AD%A6%E6%A0%A1&status=expired",
  );
});

it("授权状态与权限摘要沿用学校侧口径", () => {
  expect(agentGrantOverviewStatusLabel("active")).toBe("生效中");
  expect(agentGrantOverviewStatusLabel("expired")).toBe("已过期");
  expect(agentGrantOverviewStatusLabel("revoked")).toBe("已收回");
  expect(
    agentGrantOverviewPermissionSummary([
      "school:class:view",
      "school:class:create",
      "school:student:view",
    ]),
  ).toBe("班级管理：查看、新增；学生管理：查看");
});

it("平台导出请求复用当前筛选且不带敏感开关", () => {
  expect(
    agentGrantOverviewExportRequest(initialAgentGrantOverviewQuery()),
  ).toEqual({
    feature: "agent-grant-overview",
    query: { page: 1, pageSize: 20 },
  });
  expect(
    agentGrantOverviewExportRequest({
      ...initialAgentGrantOverviewQuery(),
      page: 2,
      keyword: "实验",
      filters: { status: "revoked" },
    }),
  ).toEqual({
    feature: "agent-grant-overview",
    query: { page: 2, pageSize: 20, keyword: "实验", status: "revoked" },
  });
});
