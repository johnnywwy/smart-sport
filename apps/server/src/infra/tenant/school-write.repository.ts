import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { v7 } from "uuid";
import { auditChanges } from "../../core/audit/audit-changes.js";
import type { DataSourceRegistry } from "../../database/registry.js";
import { outboxEvents } from "../../schema/outbox.js";
import { type auditLogs, schoolTenants } from "../../schema/public.js";
import { auditWriter } from "../audit/audit-writer.js";
import type { SchoolDatabase } from "./tenant.service.js";
export type SchoolTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
/**
 * 学校写入与平台鉴权、路由变更共享屏障。
 * 默认数据源：审计与业务同事务直写平台 audit_logs。
 * 独立数据源：业务与本地 outbox 同事务，worker 幂等回写平台审计表。
 */
export class SchoolWriteRepository {
  constructor(protected readonly sources: DataSourceRegistry) {}
  transaction<T>(run: (tx: SchoolTransaction) => Promise<T>) {
    return this.sources.get().db.transaction(run);
  }
  /** 独立数据源的本地事务：业务与本地 outbox 同提交，平台审计由 worker 回写。 */
  transactionFor<T>(
    datasourceKey: string,
    run: (tx: SchoolTransaction) => Promise<T>,
  ) {
    return this.sources.get(datasourceKey).db.transaction(run);
  }
  async lock(tx: SchoolTransaction, schoolId: string) {
    return this.lockIn(tx, schoolId, "default");
  }
  async lockFor(
    datasourceKey: string,
    tx: SchoolTransaction,
    schoolId: string,
  ) {
    return this.lockIn(tx, schoolId, datasourceKey);
  }
  private async lockIn(
    tx: SchoolTransaction,
    schoolId: string,
    datasourceKey: string,
  ) {
    // 独立库的 public 只含投递基础设施，没有平台登记表，跳过平台屏障与登记行查询。
    if (datasourceKey !== "default") return undefined;
    await tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR SHARE`,
    );
    await tx.execute(
      sql`SELECT version FROM public.tenant_registry_revision WHERE singleton=true FOR SHARE`,
    );
    return (
      await tx
        .select()
        .from(schoolTenants)
        .where(
          and(
            eq(schoolTenants.schoolId, schoolId),
            isNull(schoolTenants.deletedAt),
          ),
        )
    )[0];
  }
  isLocal(school: SchoolDatabase) {
    return this.sources.keyOfDb(school.db) === "default";
  }
  audit(tx: SchoolTransaction, input: typeof auditLogs.$inferInsert) {
    return auditWriter.write(tx, input);
  }
  /** 按数据源分流审计：默认直写平台表，独立库写本地 outbox 由 worker 回写。 */
  auditWrite(
    tx: SchoolTransaction,
    datasourceKey: string,
    input: typeof auditLogs.$inferInsert,
  ) {
    if (datasourceKey === "default") return this.audit(tx, input);
    return this.auditRemote(tx, input);
  }
  /**
   * 独立数据源审计：把已清洗的审计行写入本地 outbox_events，
   * 与业务同事务提交；平台 worker 的 audit.recorded 消费者再写入 audit_logs。
   * schoolId 为空时不产生跨库事件（账号级审计不进学校库）。
   */
  async auditRemote(
    tx: SchoolTransaction,
    input: typeof auditLogs.$inferInsert,
  ) {
    const schoolId = input.schoolId;
    if (!schoolId) return;
    const audit = {
      id: (input.id ?? v7()) as string,
      schoolId,
      userId: input.userId ?? null,
      identityId: input.identityId ?? null,
      orgId: input.orgId ?? null,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      changes: auditChanges(input.changes ?? null),
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      traceId: input.traceId ?? null,
      createdAt: (input.createdAt ?? new Date()).toISOString(),
    };
    await tx.insert(outboxEvents).values({
      topic: "audit.recorded",
      schoolId,
      payload: { recordId: audit.id, version: 0, audit },
      createdBy: input.identityId ?? null,
      updatedBy: input.identityId ?? null,
    });
  }
}
