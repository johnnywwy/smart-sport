import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
} from "./common.js";

/**
 * “谁能访问本校数据”（T-196）。
 * 当前可访问人员只回姓名与所属组织/部门及能做的事，不回技术标识与范围明细；
 * 访问记录只回最近 30 天外部（非本校）访问的审计摘要，不含变更明文。
 */
export const schoolAccessorKindSchema = z.enum(["company", "agent"]);
export const schoolAccessorSchema = z.strictObject({
  /** 同一账号在不同组织各一份进入；只用于前端列表键，不表示可选择其他身份。 */
  identityId: idSchema,
  name: z.string().min(1).max(128),
  kind: schoolAccessorKindSchema,
  organizationName: z.string().min(1).max(128),
  departmentName: z.string().max(128).nullable(),
  /** 能做的事：如“学生 · 查看”，服务端按权限声明生成，不接受客户端传入。 */
  capabilities: z.array(z.string().min(1).max(64)).max(64),
});
export const schoolAccessorListSchema = paginatedSchema(schoolAccessorSchema);

export const schoolAccessRecordSchema = z.strictObject({
  id: idSchema,
  operatorName: z.string().max(128).nullable(),
  identityType: z.enum(["company", "bureau", "agent"]).nullable(),
  organizationName: z.string().max(128).nullable(),
  action: z.string().min(1).max(100),
  /** 本次记录是否另含敏感查看；只标记事实，不回显明文业务值。 */
  sensitiveViewed: z.boolean(),
  createdAt: timestampSchema,
});
export const schoolAccessRecordListSchema = paginatedSchema(
  schoolAccessRecordSchema,
);

export const schoolAccessorsQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
});
export const schoolAccessRecordsQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
});

export type SchoolAccessorKind = z.infer<typeof schoolAccessorKindSchema>;
export type SchoolAccessor = z.infer<typeof schoolAccessorSchema>;
export type SchoolAccessorList = z.infer<typeof schoolAccessorListSchema>;
export type SchoolAccessRecord = z.infer<typeof schoolAccessRecordSchema>;
export type SchoolAccessRecordList = z.infer<
  typeof schoolAccessRecordListSchema
>;
export type SchoolAccessorsQuery = z.infer<typeof schoolAccessorsQuerySchema>;
export type SchoolAccessRecordsQuery = z.infer<
  typeof schoolAccessRecordsQuerySchema
>;
