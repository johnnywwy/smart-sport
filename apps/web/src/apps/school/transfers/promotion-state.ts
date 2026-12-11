import {
  type PromotionTransfer,
  type PromotionTransferDirection,
  promotionTransferConfirmSchema,
} from "@smart-sport/contracts";
import type { FormSchema } from "../../../shared/components/schema-form/types";

export type PromotionRow = Omit<PromotionTransfer, "allowedActions"> & {
  allowedActions: readonly string[];
};

export type PromotionTarget =
  | { mode: "confirm"; row: PromotionRow }
  | { mode: "reject"; row: PromotionRow }
  | { mode: "cancel"; row: PromotionRow }
  | { mode: "view"; row: PromotionRow };

export const promotionDirectionFilters = [
  { id: "all", label: "全部方向" },
  { id: "in", label: "转入本校" },
  { id: "out", label: "送出本校" },
] as const;

export const promotionStatusFilters = [
  { id: "pending", label: "待确认" },
  { id: "approved", label: "已接收" },
  { id: "rejected", label: "已拒绝" },
  { id: "cancelled", label: "已撤回" },
  { id: "expired", label: "已超时" },
] as const;

export function promotionDirectionLabel(direction: PromotionTransferDirection) {
  return direction === "in" ? "转入本校" : "送出本校";
}

/** 状态文案区分“等本校接收”和“等对方接收”，与转学同一口径。 */
export function promotionStatusLabel(row: {
  status: PromotionTransfer["status"];
  direction: PromotionTransferDirection;
}) {
  switch (row.status) {
    case "pending":
      return row.direction === "in" ? "待本校接收" : "等待对方接收";
    case "approved":
      return "已接收";
    case "rejected":
      return "已拒绝";
    case "cancelled":
      return "已撤回";
    default:
      return "已超时";
  }
}

export function formatPromotionDate(iso: string) {
  return iso.slice(0, 10);
}

/** 确认接收复用公共写契约：班级与学号必填，版本由弹窗注入。 */
export function promotionConfirmFormSchema(
  version: number,
): FormSchema<{ classId: string; studentNo: string; comment?: string }> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      const comment = typeof raw.comment === "string" ? raw.comment.trim() : "";
      const result = promotionTransferConfirmSchema.safeParse({
        version,
        classId: raw.classId,
        studentNo:
          typeof raw.studentNo === "string"
            ? raw.studentNo.trim()
            : raw.studentNo,
        ...(comment ? { comment } : {}),
      });
      if (!result.success) return result;
      return {
        success: true as const,
        data: {
          classId: result.data.classId,
          studentNo: result.data.studentNo,
          ...(result.data.comment ? { comment: result.data.comment } : {}),
        },
      };
    },
  };
}
