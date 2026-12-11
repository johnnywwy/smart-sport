import { z } from "zod";
import { idSchema } from "./common.js";

export const outboxTopicSchema = z.enum([
  "school.student.created",
  "school.student.status_changed",
  "school.student.no_changed",
  "subscription.changed",
  "onboarding.provision.requested",
  "onboarding.completed",
  "scope.changed",
  "import.confirm.requested",
  "import.undo.requested",
  "export.create.requested",
  "tenant.export.requested",
  "message.email.requested",
  "rollover.run.requested",
  "rollover.undo.requested",
  "audit.recorded",
]);
export type OutboxTopic = z.infer<typeof outboxTopicSchema>;

/**
 * 跨数据源审计行：只能由服务端审计清洗后写入本地 outbox，
 * 平台 worker 幂等回写 audit_logs。changes 已去敏，禁止放入明文凭据。
 */
export const auditOutboxPayloadSchema = z.strictObject({
  recordId: idSchema,
  version: z.int().nonnegative(),
  audit: z.strictObject({
    id: idSchema,
    schoolId: idSchema.nullable(),
    userId: idSchema.nullable(),
    identityId: idSchema.nullable(),
    orgId: idSchema.nullable(),
    action: z.string().min(1).max(128),
    targetType: z.string().min(1).max(64).nullable(),
    targetId: idSchema.nullable(),
    changes: z.unknown(),
    ip: z.string().max(64).nullable(),
    userAgent: z.string().max(512).nullable(),
    traceId: idSchema.nullable(),
    createdAt: z.string().datetime(),
  }),
});

/** 只传业务引用；禁止把凭据、证件或手机号快照写入事件。 */
export const outboxEventInputSchema = z
  .strictObject({
    topic: outboxTopicSchema,
    schoolId: idSchema.nullable(),
    payload: z.strictObject({
      recordId: idSchema,
      version: z.int().nonnegative(),
    }),
  })
  .superRefine((event, context) => {
    if (
      (event.topic.startsWith("school.") ||
        event.topic.startsWith("onboarding.")) &&
      !event.schoolId
    ) {
      context.addIssue({
        code: "custom",
        path: ["schoolId"],
        message: "学校事件必须指定学校",
      });
    }
  });

/** audit.recorded 使用独立的完整审计行载荷，不与普通引用事件共用宽松校验。 */
export const auditOutboxEventInputSchema = z
  .strictObject({
    topic: z.literal("audit.recorded"),
    schoolId: idSchema,
    payload: auditOutboxPayloadSchema,
  })
  .superRefine((event, context) => {
    if (event.payload.recordId !== event.payload.audit.id)
      context.addIssue({
        code: "custom",
        path: ["payload", "recordId"],
        message: "审计事件的 recordId 必须等于审计记录 ID",
      });
    if (event.payload.audit.schoolId !== event.schoolId)
      context.addIssue({
        code: "custom",
        path: ["payload", "audit", "schoolId"],
        message: "审计事件的 audit.schoolId 必须与事件 schoolId 一致",
      });
  });
export type OutboxEventInput =
  | z.infer<typeof outboxEventInputSchema>
  | z.infer<typeof auditOutboxEventInputSchema>;
export type AuditOutboxEventInput = z.infer<typeof auditOutboxEventInputSchema>;
export type AuditOutboxPayload = z.infer<typeof auditOutboxPayloadSchema>;

/** 队列不复制业务载荷；数据源仅接受服务器已配置的key。 */
export const outboxReferenceSchema = z.strictObject({
  datasource: z.string().regex(/^[a-z][a-z0-9_]*$/),
  eventId: idSchema,
});
export type OutboxReference = z.infer<typeof outboxReferenceSchema>;
