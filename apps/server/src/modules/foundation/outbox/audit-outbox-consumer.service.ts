import { auditOutboxEventInputSchema } from "@smart-sport/contracts";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import type { OutboxEvent, OutboxTransaction } from "./outbox.repository.js";

/**
 * 独立数据源审计回写消费者：worker 侧直接构造，不走请求上下文。
 * 已清洗的审计行经本地 outbox 投递，这里在平台库事务内写入 audit_logs，
 * 与 outbox_consumptions 回执同提交；重复事件不会二次写入。
 */
export class AuditOutboxConsumer {
  async handle(tx: OutboxTransaction, event: OutboxEvent) {
    const parsed = auditOutboxEventInputSchema.parse({
      topic: event.topic,
      schoolId: event.schoolId,
      payload: event.payload,
    });
    const audit = parsed.payload.audit;
    await auditWriter.write(tx, {
      id: audit.id,
      userId: audit.userId,
      identityId: audit.identityId,
      orgId: audit.orgId,
      schoolId: audit.schoolId,
      action: audit.action,
      targetType: audit.targetType,
      targetId: audit.targetId,
      changes: audit.changes,
      ip: audit.ip,
      userAgent: audit.userAgent,
      traceId: audit.traceId,
      createdAt: new Date(audit.createdAt),
    });
    return { written: true as const };
  }
}
