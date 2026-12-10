import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  versionSchema,
} from "./common.js";
import { taskSchema } from "./tasks.js";

export const tenantStatusSchema = z.enum([
  "provisioning",
  "active",
  "failed",
  "suspended",
  "archived",
  "destroyed",
]);
export type TenantStatus = z.infer<typeof tenantStatusSchema>;

export const tenantListQuerySchema = paginationQuerySchema
  .extend({ status: tenantStatusSchema.optional() })
  .strict();
export type TenantListQuery = z.infer<typeof tenantListQuerySchema>;

export const tenantParamsSchema = z.strictObject({ schoolId: idSchema });
export type TenantParams = z.infer<typeof tenantParamsSchema>;

export const tenantExportRequestSchema = z.strictObject({});
export type TenantExportRequest = z.infer<typeof tenantExportRequestSchema>;

export const tenantVersionSchema = z.strictObject({
  version: versionSchema,
});
export type TenantVersionInput = z.infer<typeof tenantVersionSchema>;

export const tenantActionSchema = z.enum(["export", "archive", "destroy"]);
export type TenantAction = z.infer<typeof tenantActionSchema>;

export const tenantSchema = z.strictObject({
  schoolId: idSchema,
  schoolName: z.string().min(1),
  schemaName: z.string().regex(/^school_[0-9a-f]{32}$/),
  datasource: z.string().regex(/^[a-z][a-z0-9_]*$/),
  schemaVersion: z.int().nonnegative(),
  status: tenantStatusSchema,
  version: versionSchema,
  /** 是否存在已批准且文件仍有效的全量导出交付，销毁按钮以此为准。 */
  deliveryConfirmed: z.boolean(),
  allowedActions: z.array(tenantActionSchema),
});
export type Tenant = z.infer<typeof tenantSchema>;

export const tenantListSchema = paginatedSchema(tenantSchema);
export type TenantList = z.infer<typeof tenantListSchema>;

/**
 * 学校库导出是异步任务：请求线程只登记任务与导出请求并立即返回；
 * 压缩包与交付待办在 worker 完成事务里生成，任务中心可查看进度与产物。
 */
export const tenantExportResultSchema = z.strictObject({
  task: taskSchema,
});
export type TenantExportResult = z.infer<typeof tenantExportResultSchema>;
