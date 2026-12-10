import { z } from "zod";
import { classSchoolParamsSchema } from "./classes.js";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

/**
 * 毕业送对口：原学校在升级时生成待确认的升学转入记录，目标学校确认时
 * 选班级、填学号后建档。direction 相对当前学校：in 为等本校接收，
 * out 为已送出等对方接收。与普通转学区别在方向相反且确认时才分班，
 * 因此单独一张表，不复用 transfer_requests 的必填班级与学号。
 */
export const promotionTransferStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "expired",
]);
export const promotionTransferDirectionSchema = z.enum(["in", "out"]);
export const promotionTransferListDirectionSchema = z.enum([
  "in",
  "out",
  "all",
]);
export const promotionTransferActionSchema = z.enum([
  "confirm",
  "reject",
  "cancel",
]);
export const promotionTransferListQuerySchema = paginationQuerySchema
  .extend({
    direction: promotionTransferListDirectionSchema.default("all"),
    status: promotionTransferStatusSchema.optional(),
  })
  .strict();
export const promotionTransferParamsSchema = classSchoolParamsSchema.extend({
  id: idSchema,
});
/** 目标学校确认接收：班级与学号必须当场给出，证件信息不下放前端。 */
export const promotionTransferConfirmSchema = z.strictObject({
  version: versionSchema,
  classId: idSchema,
  studentNo: z.string().trim().min(1).max(64),
  comment: z.string().trim().min(1).max(500).optional(),
});
export const promotionTransferRejectSchema = z.strictObject({
  version: versionSchema,
  comment: z.string().trim().min(1).max(500),
});
export const promotionTransferCancelSchema = z.strictObject({
  version: versionSchema,
});
export const promotionTransferSchema = z.strictObject({
  id: idSchema,
  no: z.string().min(1),
  status: promotionTransferStatusSchema,
  /** 相对当前查询学校的方向，由服务端按本校是原学校还是目标学校判定。 */
  direction: promotionTransferDirectionSchema,
  studentName: z.string().min(1),
  maskedIdNo: z.string().min(1),
  fromSchoolName: z.string().min(1),
  toSchoolName: z.string().min(1),
  createdAt: timestampSchema,
  decidedAt: timestampSchema.nullable(),
  comment: z.string().nullable(),
  version: versionSchema,
  /** 目标学校可 confirm / reject；原学校在对方未确认时可 cancel；已处理为空。 */
  allowedActions: z.array(promotionTransferActionSchema),
});
export const promotionTransferListSchema = paginatedSchema(
  promotionTransferSchema,
);
export type PromotionTransferStatus = z.infer<
  typeof promotionTransferStatusSchema
>;
export type PromotionTransferDirection = z.infer<
  typeof promotionTransferDirectionSchema
>;
export type PromotionTransferListDirection = z.infer<
  typeof promotionTransferListDirectionSchema
>;
export type PromotionTransferAction = z.infer<
  typeof promotionTransferActionSchema
>;
export type PromotionTransferConfirm = z.infer<
  typeof promotionTransferConfirmSchema
>;
export type PromotionTransferReject = z.infer<
  typeof promotionTransferRejectSchema
>;
export type PromotionTransferCancel = z.infer<
  typeof promotionTransferCancelSchema
>;
export type PromotionTransfer = z.infer<typeof promotionTransferSchema>;
export type PromotionTransferList = z.infer<typeof promotionTransferListSchema>;
export type PromotionTransferListQuery = z.infer<
  typeof promotionTransferListQuerySchema
>;
