import {
  type AgentGrant,
  type AgentGrantStatus,
  agentDelegablePermissions,
  type CreateAgentGrant,
  createAgentGrantSchema,
  type UpdateAgentGrant,
  updateAgentGrantSchema,
} from "@smart-sport/contracts";
import type { FormSchema } from "../../../shared/components/schema-form/types";

export type AgentGrantRow = Omit<AgentGrant, "allowedActions"> & {
  allowedActions: readonly string[];
};

export type AgentGrantTarget =
  | { mode: "update"; row: AgentGrantRow }
  | { mode: "revoke"; row: AgentGrantRow };

export const agentGrantStatusFilters = [
  { id: "active", label: "生效中" },
  { id: "expired", label: "已过期" },
  { id: "revoked", label: "已收回" },
] as const;

export function agentGrantStatusLabel(status: AgentGrantStatus) {
  if (status === "active") return "生效中";
  if (status === "expired") return "已过期";
  return "已收回";
}

const agentGrantFeatureLabels: Record<string, string> = {
  class: "班级管理",
  "teaching-class": "教学班",
  student: "学生管理",
  teacher: "教师管理",
};
const agentGrantActionLabels: Record<string, string> = {
  view: "查看",
  create: "新增",
  update: "编辑",
  import: "导入",
  export: "导出",
};

/** 可委派清单按菜单分组，复选框只列出真正能授予的动作。 */
export const agentGrantPermissionGroups = (
  ["class", "teaching-class", "student", "teacher"] as const
).map((feature) => ({
  feature,
  label: agentGrantFeatureLabels[feature] ?? feature,
  permissions: agentDelegablePermissions.filter((code) =>
    code.startsWith(`school:${feature}:`),
  ),
}));

export function agentGrantPermissionLabel(code: string) {
  const [, feature, action] = code.split(":");
  return `${agentGrantFeatureLabels[feature ?? ""] ?? feature}·${
    agentGrantActionLabels[action ?? ""] ?? action
  }`;
}

export function agentGrantActionLabel(action: string) {
  return agentGrantActionLabels[action] ?? action;
}

export function agentGrantPermissionSummary(permissions: readonly string[]) {
  if (permissions.length === 0) return "暂无授权动作";
  return agentGrantPermissionGroups
    .map((group) => {
      const actions = group.permissions
        .filter((code) => permissions.includes(code))
        .map(
          (code) => agentGrantActionLabels[code.split(":")[2] ?? ""] ?? code,
        );
      return actions.length > 0
        ? `${group.label}：${actions.join("、")}`
        : null;
    })
    .filter((item): item is string => item !== null)
    .join("；");
}

/** 任何授权都不包括的动作，展示给授权方确认边界。 */
export const agentGrantExcludedItems = [
  "删除数据",
  "查看证件号明文",
  "成员与角色",
  "系统设置",
] as const;

/** 到期日按上海时区换算成日期输入值，避免时区导致差一天。 */
export function formatShanghaiDate(iso: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function toValidTo(date: unknown) {
  const trimmed = typeof date === "string" ? date.trim() : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T00:00:00+08:00`;
  return trimmed;
}

function toPermissions(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === "string")
    : [];
}

/** 授权与调整共用公共契约；到期日必填由 schema 强制，不接受长期授权。 */
export function agentGrantCreateFormSchema(): FormSchema<CreateAgentGrant> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      return createAgentGrantSchema.safeParse({
        agentId: raw.agentId,
        permissions: toPermissions(raw.permissions),
        validTo: toValidTo(raw.validTo),
        version: 0,
      });
    },
  };
}

export function agentGrantUpdateFormSchema(
  version: number,
): FormSchema<UpdateAgentGrant> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      return updateAgentGrantSchema.safeParse({
        permissions: toPermissions(raw.permissions),
        validTo: toValidTo(raw.validTo),
        version,
      });
    },
  };
}
