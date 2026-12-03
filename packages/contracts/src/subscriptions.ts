import { z } from "zod";
import { appRegistry } from "./apps/registry.js";
import {
  dateSchema,
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

export const subscriptionStatusSchema = z.enum([
  "trial",
  "active",
  "grace",
  "suspended",
]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;
export const schoolAppSourceSchema = z.enum(["contract", "trial", "gift"]);
export const subscriptionParamsSchema = z.strictObject({ schoolId: idSchema });
export const subscriptionQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  status: subscriptionStatusSchema.optional(),
  expiringInDays: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.int().min(0).max(3650))
    .optional(),
  keyword: z.string().trim().min(1).max(128).optional(),
});
export const schoolAppSchema = z.object({
  code: z.enum(
    Object.keys(appRegistry) as [
      keyof typeof appRegistry,
      ...(keyof typeof appRegistry)[],
    ],
  ),
  name: z.string().min(1),
  startDate: dateSchema,
  endDate: dateSchema,
  source: schoolAppSourceSchema,
});
export const subscriptionSchema = z.object({
  id: idSchema,
  schoolId: idSchema,
  schoolName: z.string().min(1),
  no: z.string().min(1),
  contractNo: z.string().nullable(),
  serviceStart: dateSchema,
  serviceEnd: dateSchema,
  graceDays: z.int().min(0).max(365),
  graceEnd: dateSchema,
  status: subscriptionStatusSchema,
  salesIdentityId: idSchema.nullable(),
  salesName: z.string().nullable(),
  version: versionSchema,
  allowedActions: z.array(z.literal("view")),
});
export const subscriptionsSchema = paginatedSchema(subscriptionSchema);
export const subscriptionLogSchema = z.object({
  id: idSchema,
  action: z.enum(["initialize", "status_changed", "request_approved"]),
  previousStatus: subscriptionStatusSchema.nullable(),
  status: subscriptionStatusSchema,
  serviceStart: dateSchema,
  serviceEnd: dateSchema,
  graceDays: z.int().min(0).max(365),
  apps: z.array(schoolAppSchema),
  createdAt: timestampSchema,
});
export const subscriptionDetailSchema = subscriptionSchema.extend({
  apps: z.array(schoolAppSchema),
  history: z.array(subscriptionLogSchema),
});
export const schoolAppsSchema = z.object({
  schoolId: idSchema,
  status: subscriptionStatusSchema,
  serviceEnd: dateSchema.nullable(),
  graceEnd: dateSchema.nullable(),
  accessMode: z.enum(["full", "readonly", "export", "unavailable"]),
  apps: z.array(schoolAppSchema),
});
export type SubscriptionQuery = z.infer<typeof subscriptionQuerySchema>;
export type SchoolApp = z.infer<typeof schoolAppSchema>;
export type Subscription = z.infer<typeof subscriptionSchema>;
export type SubscriptionDetail = z.infer<typeof subscriptionDetailSchema>;
export type SchoolApps = z.infer<typeof schoolAppsSchema>;

/** 开通、续约、变更应用的申请与审核；同一学校同时只允许一条待审记录。 */
export const subscriptionRequestTypeSchema = z.enum([
  "open",
  "renew",
  "change",
]);
export const subscriptionRequestStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "cancelled",
]);
export const subscriptionRequestParamsSchema = z.strictObject({
  schoolId: idSchema,
  id: idSchema,
});
export const subscriptionRequestAppSchema = z.strictObject({
  code: z.enum(
    Object.keys(appRegistry) as [
      keyof typeof appRegistry,
      ...(keyof typeof appRegistry)[],
    ],
  ),
  startDate: dateSchema,
  endDate: dateSchema,
  source: schoolAppSourceSchema,
});
export const subscriptionRequestCreateSchema = z
  .strictObject({
    type: subscriptionRequestTypeSchema,
    contractNo: z.string().trim().min(1).max(128).nullable().default(null),
    serviceStart: dateSchema,
    serviceEnd: dateSchema,
    graceDays: z.int().min(0).max(365).optional(),
    salesIdentityId: idSchema.nullable().default(null),
    apps: z.array(subscriptionRequestAppSchema).max(32).default([]),
  })
  .superRefine((value, ctx) => {
    if (value.serviceEnd < value.serviceStart)
      ctx.addIssue({
        code: "custom",
        path: ["serviceEnd"],
        message: "结束日期不能早于开始日期",
      });
    if (value.type === "renew" && !value.contractNo)
      ctx.addIssue({
        code: "custom",
        path: ["contractNo"],
        message: "续约申请必须填写合同编号",
      });
    const codes = new Set<string>();
    for (const [index, app] of value.apps.entries()) {
      if (app.endDate < app.startDate)
        ctx.addIssue({
          code: "custom",
          path: ["apps", index, "endDate"],
          message: "应用结束日期不能早于开始日期",
        });
      if (codes.has(app.code))
        ctx.addIssue({
          code: "custom",
          path: ["apps", index, "code"],
          message: "同一应用不能重复",
        });
      codes.add(app.code);
    }
  });
export const subscriptionRequestQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  status: subscriptionRequestStatusSchema.optional(),
  type: subscriptionRequestTypeSchema.optional(),
});
/** 通过可附言；驳回必须说明原因，与处理记录一起落库。 */
export const subscriptionRequestApproveSchema = z.strictObject({
  version: versionSchema,
  comment: z.string().trim().min(1).max(500).optional(),
});
export const subscriptionRequestRejectSchema = z.strictObject({
  version: versionSchema,
  comment: z.string().trim().min(1).max(500),
});
export const subscriptionRequestSchema = z.strictObject({
  id: idSchema,
  no: z.string().min(1),
  schoolId: idSchema,
  schoolName: z.string().min(1),
  type: subscriptionRequestTypeSchema,
  status: subscriptionRequestStatusSchema,
  contractNo: z.string().nullable(),
  serviceStart: dateSchema,
  serviceEnd: dateSchema,
  graceDays: z.int().min(0).max(365),
  salesIdentityId: idSchema.nullable(),
  salesName: z.string().nullable(),
  apps: z.array(schoolAppSchema),
  requesterIdentityId: idSchema,
  requesterName: z.string().nullable(),
  decidedBy: idSchema.nullable(),
  decidedAt: timestampSchema.nullable(),
  comment: z.string().nullable(),
  createdAt: timestampSchema,
  version: versionSchema,
  /** 仅当待审、具备审核权限且不是自己提交时给出动作。 */
  allowedActions: z.array(z.enum(["approve", "reject"])),
});
export const subscriptionRequestsSchema = paginatedSchema(
  subscriptionRequestSchema,
);
export const subscriptionRequestOptionsSchema = z.strictObject({
  canCreate: z.boolean(),
  canApprove: z.boolean(),
});
export type SubscriptionRequestType = z.infer<
  typeof subscriptionRequestTypeSchema
>;
export type SubscriptionRequestStatus = z.infer<
  typeof subscriptionRequestStatusSchema
>;
export type SubscriptionRequestCreate = z.infer<
  typeof subscriptionRequestCreateSchema
>;
export type SubscriptionRequestQuery = z.infer<
  typeof subscriptionRequestQuerySchema
>;
export type SubscriptionRequestApprove = z.infer<
  typeof subscriptionRequestApproveSchema
>;
export type SubscriptionRequestReject = z.infer<
  typeof subscriptionRequestRejectSchema
>;
export type SubscriptionRequest = z.infer<typeof subscriptionRequestSchema>;
export type SubscriptionRequestApp = z.infer<
  typeof subscriptionRequestAppSchema
>;
export type SubscriptionRequestOptions = z.infer<
  typeof subscriptionRequestOptionsSchema
>;
export const subscriptionExamples = {
  apps: schoolAppsSchema.parse({
    schoolId: "019a9a40-0000-7000-8000-000000000001",
    status: "grace",
    serviceEnd: "2026-11-19",
    graceEnd: "2026-11-21",
    accessMode: "readonly",
    apps: [
      {
        code: "school",
        name: "学校基础数据",
        startDate: "2026-11-01",
        endDate: "2026-11-19",
        source: "trial",
      },
    ],
  }),
};
