import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

/** 待办来源类型；多级审批流按 spec11 不做，只保留业务动作类待办。 */
export const todoTypeSchema = z.enum([
  "transfer_confirm",
  "promotion_confirm",
  "subscription_review",
  "tenant_delivery_confirm",
  "agent_grant_renewal",
]);
export const todoStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "expired",
]);
/** 列表页签：待我组织处理、我组织已处理、我发起的。 */
export const todoTabSchema = z.enum(["pending", "done", "mine"]);
export const todoActionSchema = z.enum(["approve", "reject"]);
export const todoListQuerySchema = paginationQuerySchema
  .extend({ tab: todoTabSchema.default("pending") })
  .strict();
export const todoParamsSchema = z.strictObject({ id: idSchema });
/** 通过可附言；驳回必须说明原因，与处理记录一起落库。 */
export const todoApproveSchema = z.strictObject({
  version: versionSchema,
  comment: z.string().trim().min(1).max(500).optional(),
});
export const todoRejectSchema = z.strictObject({
  version: versionSchema,
  comment: z.string().trim().min(1).max(500),
});
export const todoSchema = z.strictObject({
  id: idSchema,
  no: z.string().min(1),
  type: todoTypeSchema,
  title: z.string().min(1),
  status: todoStatusSchema,
  requiredPermission: z.string().min(1),
  refType: z.string().min(1),
  refId: idSchema,
  payload: z.json(),
  handledBy: idSchema.nullable(),
  handledAt: timestampSchema.nullable(),
  comment: z.string().nullable(),
  createdAt: timestampSchema,
  version: versionSchema,
  /** 仅当待办仍待处理、归属当前组织且当前身份具备所需权限时给出动作。 */
  allowedActions: z.array(todoActionSchema),
});
/** 待处理数量独立于列表页签，供顶栏角标在任意分页下取值。 */
export const todoListSchema = paginatedSchema(todoSchema).extend({
  pendingCount: z.int().nonnegative(),
});
export const todoCountSchema = z.strictObject({
  pending: z.int().nonnegative(),
  done: z.int().nonnegative(),
  mine: z.int().nonnegative(),
});
export type TodoType = z.infer<typeof todoTypeSchema>;
export type TodoStatus = z.infer<typeof todoStatusSchema>;
export type TodoTab = z.infer<typeof todoTabSchema>;
export type TodoAction = z.infer<typeof todoActionSchema>;
export type Todo = z.infer<typeof todoSchema>;
export type TodoList = z.infer<typeof todoListSchema>;
export type TodoListQuery = z.infer<typeof todoListQuerySchema>;
export type TodoApprove = z.infer<typeof todoApproveSchema>;
export type TodoReject = z.infer<typeof todoRejectSchema>;
export type TodoCount = z.infer<typeof todoCountSchema>;
