import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DataSourceRegistry, DRIZZLE } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import { outboxEvents } from "../../../schema/outbox.js";
import { organizations, schoolTenants, tasks } from "../../../schema/public.js";

export type OpsTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];

@Injectable()
export class OpsRepository {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    @Inject(DataSourceRegistry) private readonly sources: DataSourceRegistry,
  ) {}

  transaction<T>(callback: (tx: OpsTransaction) => Promise<T>) {
    return this.db.transaction(callback);
  }

  lockPolicy(tx: OpsTransaction) {
    return tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR UPDATE`,
    );
  }

  /** 队列死信只回最小字段：主题、学校、次数与时间，不带事件载荷。 */
  async queueFailures(limit = 100) {
    const items: {
      id: string;
      datasource: string;
      topic: string;
      schoolId: string | null;
      attempts: number;
      updatedAt: Date;
    }[] = [];
    for (const source of this.sources.keys()) {
      let rows: {
        id: string;
        topic: string;
        schoolId: string | null;
        attempts: number;
        updatedAt: Date;
      }[] = [];
      try {
        rows = await this.sources
          .get(source)
          .db.select({
            id: outboxEvents.id,
            topic: outboxEvents.topic,
            schoolId: outboxEvents.schoolId,
            attempts: outboxEvents.attempts,
            updatedAt: outboxEvents.updatedAt,
          })
          .from(outboxEvents)
          .where(
            and(
              eq(outboxEvents.status, "failed"),
              isNull(outboxEvents.deletedAt),
            ),
          )
          .orderBy(desc(outboxEvents.updatedAt))
          .limit(limit);
      } catch {
        // 单个数据源不可用不阻断其余来源的运维列表。
        continue;
      }
      for (const row of rows)
        items.push({
          id: row.id.toLowerCase(),
          datasource: source,
          topic: row.topic,
          schoolId: row.schoolId?.toLowerCase() ?? null,
          attempts: row.attempts,
          updatedAt: row.updatedAt,
        });
    }
    items.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    return { items: items.slice(0, limit), sources: this.sources.keys() };
  }

  async resetQueueFailure(datasource: string, id: string, actorId: string) {
    const db = this.sources.get(datasource).db;
    const [row] = await db
      .update(outboxEvents)
      .set({
        status: "pending",
        attempts: 0,
        nextRetryAt: sql`clock_timestamp()`,
        publishedAt: null,
        lastError: null,
        updatedAt: sql`clock_timestamp()`,
        updatedBy: actorId,
        version: sql`${outboxEvents.version} + 1`,
      })
      .where(
        and(
          eq(outboxEvents.id, id),
          eq(outboxEvents.status, "failed"),
          isNull(outboxEvents.deletedAt),
        ),
      )
      .returning({ id: outboxEvents.id, topic: outboxEvents.topic });
    return row;
  }

  /** 学校库迁移状态：只列需要关注（provisioning/failed）的登记，其余不进面板。 */
  async tenantMigrations() {
    const rows = await this.db
      .select({ tenant: schoolTenants, schoolName: organizations.name })
      .from(schoolTenants)
      .innerJoin(organizations, eq(organizations.id, schoolTenants.schoolId))
      .where(
        and(
          isNull(schoolTenants.deletedAt),
          eq(organizations.type, "school"),
          inArray(schoolTenants.status, ["provisioning", "failed"]),
        ),
      )
      .orderBy(schoolTenants.schoolId);
    return rows;
  }

  async tenantBySchool(schoolId: string, tx?: OpsTransaction) {
    const db = tx ?? this.db;
    const [row] = await db
      .select({ tenant: schoolTenants, schoolName: organizations.name })
      .from(schoolTenants)
      .innerJoin(organizations, eq(organizations.id, schoolTenants.schoolId))
      .where(
        and(
          eq(schoolTenants.schoolId, schoolId),
          isNull(schoolTenants.deletedAt),
        ),
      );
    return row;
  }

  async failedTasks(limit = 50) {
    return this.db
      .select()
      .from(tasks)
      .where(and(eq(tasks.status, "failed"), isNull(tasks.deletedAt)))
      .orderBy(desc(tasks.updatedAt))
      .limit(limit);
  }

  async counts() {
    const [[queue], [tenantAttention], [failed]] = await Promise.all([
      this.db
        .select({ value: count() })
        .from(schoolTenants)
        .where(isNull(schoolTenants.deletedAt)),
      this.db
        .select({ value: count() })
        .from(schoolTenants)
        .where(
          and(
            isNull(schoolTenants.deletedAt),
            inArray(schoolTenants.status, ["provisioning", "failed"]),
          ),
        ),
      this.db
        .select({ value: count() })
        .from(tasks)
        .where(and(eq(tasks.status, "failed"), isNull(tasks.deletedAt))),
    ]);
    let queueFailedCount = 0;
    for (const source of this.sources.keys()) {
      try {
        const [row] = await this.sources
          .get(source)
          .db.select({ value: count() })
          .from(outboxEvents)
          .where(
            and(
              eq(outboxEvents.status, "failed"),
              isNull(outboxEvents.deletedAt),
            ),
          );
        queueFailedCount += row?.value ?? 0;
      } catch {
        // 计数失败按 0 计，面板仍可加载其余区块。
      }
    }
    void queue;
    return {
      queueFailedCount,
      tenantAttentionCount: tenantAttention?.value ?? 0,
      failedTaskCount: failed?.value ?? 0,
    };
  }

  audit(tx: OpsTransaction, input: Parameters<typeof auditWriter.write>[1]) {
    return auditWriter.write(tx, input);
  }
}
