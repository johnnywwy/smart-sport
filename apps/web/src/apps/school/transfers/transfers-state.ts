import {
  type Transfer,
  type TransferCreate,
  type TransferDirection,
  transferCreateSchema,
} from "@smart-sport/contracts";
import type { FormSchema } from "../../../shared/components/schema-form/types";

/** 列表行可打开的处理目标：同意、拒绝、撤回或只读详情。 */
export type TransferRow = Omit<Transfer, "allowedActions"> & {
  allowedActions: readonly string[];
};

export type TransferTarget =
  | { mode: "approve"; row: TransferRow }
  | { mode: "reject"; row: TransferRow }
  | { mode: "cancel"; row: TransferRow }
  | { mode: "view"; row: TransferRow };

export const transferDirectionFilters = [
  { id: "all", label: "全部方向" },
  { id: "in", label: "转入本校" },
  { id: "out", label: "转出本校" },
] as const;

export const transferStatusFilters = [
  { id: "pending", label: "待确认" },
  { id: "approved", label: "已同意" },
  { id: "rejected", label: "已拒绝" },
  { id: "cancelled", label: "已撤回" },
  { id: "expired", label: "已超时" },
] as const;

export const transferGenderOptions = [
  { value: 1, label: "男" },
  { value: 2, label: "女" },
] as const;

export function transferDirectionLabel(direction: TransferDirection) {
  return direction === "in" ? "转入本校" : "转出本校";
}

/** 状态展示在同一列表里区分“等对方”和“等本校”，避免误判待办归属。 */
export function transferStatusLabel(row: {
  status: Transfer["status"];
  direction: TransferDirection;
}) {
  switch (row.status) {
    case "pending":
      return row.direction === "out" ? "待本校确认" : "等待对方确认";
    case "approved":
      return "已同意";
    case "rejected":
      return "已拒绝";
    case "cancelled":
      return "已撤回";
    default:
      return "已超时";
  }
}

export function formatTransferDate(iso: string) {
  return iso.slice(0, 10);
}

export type TransferLookupInput = { idType: string; idNo: string };

/** 第一步只校验证件类型与证件号，查重结果由接口返回后再决定能否继续。 */
export function transferLookupFormSchema(): FormSchema<TransferLookupInput> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      const idType = typeof raw.idType === "string" ? raw.idType.trim() : "";
      const idNo = typeof raw.idNo === "string" ? raw.idNo.trim() : "";
      const issues: { path: string[]; message: string }[] = [];
      if (!idType) issues.push({ path: ["idType"], message: "请选择证件类型" });
      if (!idNo) issues.push({ path: ["idNo"], message: "请填写证件号" });
      if (issues.length > 0)
        return { success: false, error: { issues } } as const;
      return { success: true, data: { idType, idNo } } as const;
    },
  };
}

function toGenderNumber(value: unknown) {
  if (value === 1 || value === "1") return 1;
  if (value === 2 || value === "2") return 2;
  return value;
}

function toBirthdayIso(value: unknown) {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T00:00:00.000Z`;
  return trimmed;
}

/**
 * 转入信息只填建档字段；证件类型与证件号来自上一步的查重结果，不重复录入。
 * 仍复用公共 `transferCreateSchema` 校验最终提交体，避免另造规则。
 */
export function transferInfoFormSchema(
  idType: string,
  idNo: string,
): FormSchema<TransferCreate> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      return transferCreateSchema.safeParse({
        idType,
        idNo,
        studentName: raw.studentName,
        gender: toGenderNumber(raw.gender),
        birthday: toBirthdayIso(raw.birthday),
        classId: raw.classId,
        studentNo: raw.studentNo,
      });
    },
  };
}
