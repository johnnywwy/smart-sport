import type {
  AgentGrantOverview,
  AgentGrantStatus,
  ExportRequest,
} from "@smart-sport/contracts";
import type { TableQuery } from "../../../shared/components/data-table/types";

export type AgentGrantOverviewRow = AgentGrantOverview;

export const agentGrantOverviewStatusFilters = [
  { id: "active", label: "生效中" },
  { id: "expired", label: "已过期" },
  { id: "revoked", label: "已收回" },
] as const;

export function agentGrantOverviewStatusLabel(status: AgentGrantStatus) {
  if (status === "active") return "生效中";
  if (status === "expired") return "已过期";
  return "已收回";
}

/** 与学校侧授权共用同一套权限中文说明，避免总览另造一套叫法。 */
const featureLabels: Record<string, string> = {
  class: "班级管理",
  "teaching-class": "教学班",
  student: "学生管理",
  teacher: "教师管理",
};
const actionLabels: Record<string, string> = {
  view: "查看",
  create: "新增",
  update: "编辑",
  import: "导入",
  export: "导出",
};

export function agentGrantOverviewPermissionSummary(
  permissions: readonly string[],
) {
  if (permissions.length === 0) return "暂无授权动作";
  const groups = new Map<string, string[]>();
  for (const code of permissions) {
    const [, feature, action] = code.split(":");
    const featureName = featureLabels[feature ?? ""] ?? feature ?? code;
    const actionName = actionLabels[action ?? ""] ?? action ?? code;
    groups.set(featureName, [...(groups.get(featureName) ?? []), actionName]);
  }
  return [...groups.entries()]
    .map(([feature, actions]) => `${feature}：${actions.join("、")}`)
    .join("；");
}

export function formatShanghaiDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

export function formatShanghaiDateTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export const initialAgentGrantOverviewQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
});

/**
 * 导出按当前筛选条件取全量：复用总览查询契约，页码与页大小只作为
 * 服务端取数块提示，keyword 与状态筛选与列表保持一致。
 */
export function agentGrantOverviewExportRequest(
  query: TableQuery,
): Extract<ExportRequest, { feature: "agent-grant-overview" }> {
  return {
    feature: "agent-grant-overview",
    query: {
      page: query.page,
      pageSize: query.pageSize,
      ...(query.keyword ? { keyword: query.keyword } : {}),
      ...(typeof query.filters.status === "string" && query.filters.status
        ? { status: query.filters.status as AgentGrantStatus }
        : {}),
    },
  };
}

/** 只拼真实筛选条件；keyword 同时匹配学校与代理商名称，由服务端统一处理。 */
export function agentGrantOverviewQueryString(query: TableQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.keyword) params.set("keyword", query.keyword);
  const status = query.filters.status;
  if (typeof status === "string" && status) params.set("status", status);
  return params.toString();
}
