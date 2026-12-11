import { z } from "zod";
import { idSchema, timestampSchema, versionSchema } from "./common.js";
import { tenantStatusSchema } from "./tenants.js";

export const opsQueueFailureSchema = z.strictObject({
  id: idSchema,
  datasource: z.string().regex(/^[a-z][a-z0-9_]*$/),
  topic: z.string().min(1),
  schoolId: idSchema.nullable(),
  attempts: z.int().nonnegative(),
  updatedAt: timestampSchema,
  /** 是否允许重新投递：持 system:ops:update 时为 retry，否则空。 */
  allowedActions: z.array(z.literal("retry")),
});

export const opsQueueFailuresSchema = z.strictObject({
  items: z.array(opsQueueFailureSchema),
  sources: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)),
});

export const opsTenantMigrationSchema = z.strictObject({
  schoolId: idSchema,
  schoolName: z.string().min(1),
  schemaName: z.string().regex(/^school_[0-9a-f]{32}$/),
  datasource: z.string().regex(/^[a-z][a-z0-9_]*$/),
  schemaVersion: z.int().nonnegative(),
  status: tenantStatusSchema,
  lastError: z.string().nullable(),
  version: versionSchema,
  /** 是否允许重试开通/迁移：provisioning、failed 或可补开通的登记状态。 */
  canRetry: z.boolean(),
  /** 是否允许重试：canRetry 且持 system:ops:update 时为 retry，否则空。 */
  allowedActions: z.array(z.literal("retry")),
});

export const opsTenantMigrationsSchema = z.strictObject({
  items: z.array(opsTenantMigrationSchema),
});

export const opsFailedTaskSchema = z.strictObject({
  id: idSchema,
  no: z.string().min(1),
  type: z.string().min(1),
  schoolId: idSchema.nullable(),
  status: z.string().min(1),
  error: z.string().nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  version: versionSchema,
});

export const opsFailedTasksSchema = z.strictObject({
  items: z.array(opsFailedTaskSchema),
});

export const opsOverviewSchema = z.strictObject({
  queueFailedCount: z.int().nonnegative(),
  tenantAttentionCount: z.int().nonnegative(),
  failedTaskCount: z.int().nonnegative(),
});

export const opsOverviewQuerySchema = z.strictObject({});
export const opsRetryBodySchema = z.strictObject({ version: versionSchema });
export const opsQueueFailureParamsSchema = z.strictObject({
  datasource: z.string().regex(/^[a-z][a-z0-9_]*$/),
  id: idSchema,
});

export type OpsQueueFailure = z.infer<typeof opsQueueFailureSchema>;
export type OpsQueueFailures = z.infer<typeof opsQueueFailuresSchema>;
export type OpsTenantMigration = z.infer<typeof opsTenantMigrationSchema>;
export type OpsTenantMigrations = z.infer<typeof opsTenantMigrationsSchema>;
export type OpsFailedTask = z.infer<typeof opsFailedTaskSchema>;
export type OpsFailedTasks = z.infer<typeof opsFailedTasksSchema>;
export type OpsOverview = z.infer<typeof opsOverviewSchema>;
export type OpsRetryBody = z.infer<typeof opsRetryBodySchema>;

export const opsQueueRetryResultSchema = z.strictObject({ id: idSchema });
export type OpsQueueRetryResult = z.infer<typeof opsQueueRetryResultSchema>;

export const opsTenantRetryResultSchema = z.strictObject({
  status: z.enum(["active", "failed"]),
  schoolId: idSchema,
});
export type OpsTenantRetryResult = z.infer<typeof opsTenantRetryResultSchema>;
