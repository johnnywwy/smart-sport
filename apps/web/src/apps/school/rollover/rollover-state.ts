import type {
  RolloverOptions,
  RolloverPreview,
  RolloverRetention,
  RolloverRetentionReason,
  RolloverTotals,
  RolloverView,
} from "@smart-sport/contracts";
import { rolloverRetentionSchema } from "@smart-sport/contracts";

/** 本页只依赖身份与学校；学年由后端按当前标记计算，不跟随顶栏学期选择。 */
export type RolloverScope = { identityId: string; schoolId: string };

/** 五步流程：与 spec 13 的“升级前检查 → 升年级 → 办理毕业 → 任课安排 → 完成”一致。 */
export const rolloverSteps = [
  "升级前检查",
  "升年级",
  "办理毕业",
  "任课安排",
  "完成",
] as const;

export const rolloverGraduationOptions = [
  {
    value: "graduate",
    label: "只办毕业",
    description:
      "学生的档案和历史成绩保留，变成只读；由初中自己把学生转入或导入。",
  },
  {
    value: "transfer",
    label: "毕业并送到对口初中",
    description: "给对方学校生成一批转入申请，对方确认后生效。",
  },
] as const;

export const rolloverAssignmentOptions = [
  {
    value: "follow",
    label: "教师跟班走",
    description: "原来教三年级(2)班的，继续教四年级(2)班。",
  },
  {
    value: "clear",
    label: "全部清空，重新安排",
    description: "升级后在“教师管理”里重新指定。",
  },
] as const;

export const rolloverRetentionOptions = [
  { value: "repeat", label: "留级" },
  { value: "suspend", label: "休学" },
] as const;

/** 添加“不跟着升级的学生”复用公共写契约，避免另造校验规则。 */
export const rolloverRetainedFormSchema = rolloverRetentionSchema;

export function rolloverRetentionLabel(reason: RolloverRetentionReason) {
  return reason === "repeat" ? "留级" : "休学";
}

export function defaultRolloverOptions(): RolloverOptions {
  return { retained: [], graduation: "graduate", assignments: "follow" };
}

export type RolloverCheckLevel = "pass" | "advise" | "info";
export type RolloverCheckAction = { label: string; to: string };
export type RolloverCheckItem = {
  key: string;
  label: string;
  level: RolloverCheckLevel;
  detail?: string;
  action?: RolloverCheckAction;
};

const checkLevelLabels: Record<RolloverCheckLevel, string> = {
  pass: "通过",
  advise: "建议先处理",
  info: "不影响升级",
};

export function rolloverCheckLevelLabel(level: RolloverCheckLevel) {
  return checkLevelLabels[level];
}

/** 预检查项按后端真实计数生成；不编造后端没有的检查项。 */
export function buildRolloverChecks(input: {
  targetAcademicYearId: string | null;
  targetAcademicYearName: string | null;
  checks: RolloverView["checks"];
}): RolloverCheckItem[] {
  const items: RolloverCheckItem[] = [];
  const hasTarget = input.targetAcademicYearId !== null;
  items.push({
    key: "target-year",
    label: hasTarget
      ? `平台已经建好 ${input.targetAcademicYearName ?? "下一学年"}`
      : "平台还没有建好下一学年",
    level: hasTarget ? "pass" : "advise",
    ...(hasTarget
      ? {}
      : { detail: "请先在“平台管理 → 学年学期”新建下一学年，再回来升级。" }),
  });
  const { unassignedStudents, pendingTransfers, classesWithoutTeacher } =
    input.checks;
  items.push(
    unassignedStudents > 0
      ? {
          key: "unassigned",
          label: `${unassignedStudents} 名学生还没有分班`,
          level: "advise",
          action: { label: "去分班", to: "/m/base/classes" },
        }
      : { key: "unassigned", label: "没有未分班的学生", level: "pass" },
  );
  items.push(
    pendingTransfers > 0
      ? {
          key: "transfers",
          label: `${pendingTransfers} 条转学申请还没有处理`,
          level: "advise",
          action: { label: "去处理", to: "/m/base/transfers" },
        }
      : { key: "transfers", label: "没有待处理的转学申请", level: "pass" },
  );
  if (classesWithoutTeacher > 0) {
    items.push({
      key: "teacher",
      label: `${classesWithoutTeacher} 个班级没有安排体育教师`,
      level: "info",
    });
  }
  return items;
}

export function countAdviseChecks(checks: RolloverView["checks"]) {
  return (
    (checks.unassignedStudents > 0 ? 1 : 0) +
    (checks.pendingTransfers > 0 ? 1 : 0)
  );
}

export function rolloverRetainedSummary(
  retained: readonly RolloverRetention[],
) {
  return retained.length;
}

export function rolloverTotalsText(totals: RolloverTotals) {
  return `${totals.promoting.toLocaleString("zh-CN")} 人升年级，${totals.graduating.toLocaleString(
    "zh-CN",
  )} 人毕业，${totals.retained.toLocaleString("zh-CN")} 人留在原年级。`;
}

export function formatRolloverDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return iso.slice(0, 10);
}

export function formatRolloverNumber(value: number) {
  return value.toLocaleString("zh-CN");
}

/** 概览步骤条里每步的摘要文案；没有预览时退回静态说明。 */
export function rolloverStepSummaries(
  checks: RolloverView["checks"],
  preview: RolloverPreview | undefined,
) {
  return [
    `有 ${countAdviseChecks(checks)} 项需要留意`,
    preview
      ? `${formatRolloverNumber(preview.totals.promoting)} 名学生升入下一年级`
      : "预览各年级去向",
    preview
      ? `${formatRolloverNumber(preview.totals.graduating)} 名学生毕业`
      : "办理毕业与去向",
    "复制后可以再调整",
  ] as const;
}
