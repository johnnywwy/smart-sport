import { z } from "zod";
import { classSchoolParamsSchema } from "./classes.js";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

/** 转学申请状态；发起方撤回为 cancelled，30 天未处理由任务置为 expired。 */
export const transferStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "expired",
]);
/** 单条申请相对当前学校的视角：in 为转入本校，out 为转出本校。 */
export const transferDirectionSchema = z.enum(["in", "out"]);
/** 列表方向筛选：all 合并转入与转出，in/out 只看单个方向。 */
export const transferListDirectionSchema = z.enum(["in", "out", "all"]);
export const transferActionSchema = z.enum(["approve", "reject", "cancel"]);
export const transferListQuerySchema = paginationQuerySchema
  .extend({
    direction: transferListDirectionSchema.default("all"),
    status: transferStatusSchema.optional(),
  })
  .strict();
export const transferParamsSchema = classSchoolParamsSchema.extend({
  id: idSchema,
});
/** 目标学校发起转入：证件号只用于计算索引哈希与留待建档，不回传明文。 */
export const transferCreateSchema = z.strictObject({
  idType: z.string().trim().min(1).max(64),
  idNo: z.string().trim().min(1).max(64),
  studentName: z.string().trim().min(1).max(64),
  gender: z.union([z.literal(1), z.literal(2)]),
  birthday: z.iso.datetime(),
  classId: idSchema,
  studentNo: z.string().trim().min(1).max(64),
});
export const transferApproveSchema = z.strictObject({
  version: versionSchema,
  comment: z.string().trim().min(1).max(500).optional(),
});
export const transferRejectSchema = z.strictObject({
  version: versionSchema,
  comment: z.string().trim().min(1).max(500),
});
export const transferCancelSchema = z.strictObject({ version: versionSchema });
/** 页面对新能力按动作单独判断，不能从查看范围推断能否发起转入。 */
export const transferCapabilitiesSchema = z.strictObject({
  canCreate: z.boolean(),
});
export const transferSchema = z.strictObject({
  id: idSchema,
  no: z.string().min(1),
  status: transferStatusSchema,
  /** 相对当前查询学校的方向，由服务端按本校是原学校还是目标学校判定。 */
  direction: transferDirectionSchema,
  studentName: z.string().min(1),
  maskedIdNo: z.string().min(1),
  fromSchoolName: z.string().min(1),
  toSchoolName: z.string().min(1),
  createdAt: timestampSchema,
  decidedAt: timestampSchema.nullable(),
  comment: z.string().nullable(),
  version: versionSchema,
  /** 原学校可 approve / reject；目标学校可 cancel；已处理或非本方一律为空。 */
  allowedActions: z.array(transferActionSchema),
});
export const transferListSchema = paginatedSchema(transferSchema);
export type TransferStatus = z.infer<typeof transferStatusSchema>;
export type TransferDirection = z.infer<typeof transferDirectionSchema>;
export type TransferListDirection = z.infer<typeof transferListDirectionSchema>;
export type TransferAction = z.infer<typeof transferActionSchema>;
export type TransferCreate = z.infer<typeof transferCreateSchema>;
export type TransferApprove = z.infer<typeof transferApproveSchema>;
export type TransferReject = z.infer<typeof transferRejectSchema>;
export type TransferCancel = z.infer<typeof transferCancelSchema>;
export type TransferCapabilities = z.infer<typeof transferCapabilitiesSchema>;
export type Transfer = z.infer<typeof transferSchema>;
export type TransferList = z.infer<typeof transferListSchema>;
export type TransferListQuery = z.infer<typeof transferListQuerySchema>;
