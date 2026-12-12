import type { DeclaredPermissionCode } from "@smart-sport/contracts";

export type ExportFeatureCode =
  | "student"
  | "class"
  | "teacher"
  | "teaching-class"
  | "college"
  | "major"
  | "score"
  | "agent-grant-overview"
  | "rope-pk-report";

export type ExportFeatureDefinition = {
  label: string;
  permission: DeclaredPermissionCode;
  /** 只有声明了敏感动作的功能才允许申请明文导出。 */
  sensitivePermission: DeclaredPermissionCode | null;
};

/** 通用导出接口只接受这张白名单内的功能，未接入的列表不能借通用接口导出。 */
export const exportFeatureDefinitions: Record<
  ExportFeatureCode,
  ExportFeatureDefinition
> = {
  student: {
    label: "学生",
    permission: "school:student:export",
    sensitivePermission: "school:student:sensitive",
  },
  class: {
    label: "行政班",
    permission: "school:class:export",
    sensitivePermission: null,
  },
  teacher: {
    label: "教师",
    permission: "school:teacher:export",
    sensitivePermission: "school:teacher:sensitive",
  },
  "teaching-class": {
    label: "教学班",
    permission: "school:teaching-class:export",
    sensitivePermission: null,
  },
  college: {
    label: "学院",
    permission: "school:college:export",
    sensitivePermission: null,
  },
  major: {
    label: "专业",
    permission: "school:college:export",
    sensitivePermission: null,
  },
  score: {
    label: "成绩",
    permission: "school:score:export",
    sensitivePermission: null,
  },
  "agent-grant-overview": {
    label: "代理商授权总览",
    permission: "platform:grant:export",
    sensitivePermission: null,
  },
  "rope-pk-report": {
    label: "跳绳连麦战报",
    permission: "rope:competition:publish",
    sensitivePermission: null,
  },
};
