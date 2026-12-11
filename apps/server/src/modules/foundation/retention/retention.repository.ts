import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { DRIZZLE } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  auditLogs,
  dictItems,
  loginLogs,
  notifications,
  organizations,
  outboxEvents,
  schoolTenants,
  todos,
} from "../../../schema/public.js";

export type RetentionTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];

export type RetentionCutoff = {
  auditBefore: Date;
  loginBefore: Date;
  todoBefore: Date;
  notificationBefore: Date;
  outboxBefore: Date;
  recycleBefore: Date;
};

export type PublicPurgeCounts = {
  auditLogs: number;
  loginLogs: number;
  handledTodos: number;
  readNotifications: number;
  publishedOutboxEvents: number;
  softDeletedPublicRows: number;
};

/** 带公共字段（id/deletedAt）的表才可进入软删除过期清理，与仓储基类同一口径。 */
export type SoftDeletedTable = PgTable & {
  id: AnyPgColumn<{ data: string }>;
  deletedAt: AnyPgColumn;
};

@Injectable()
export class RetentionRepository {
  constructor(@Inject(DRIZZLE) private readonly database: NodePgDatabase) {}

  transaction<T>(callback: (tx: RetentionTransaction) => Promise<T>) {
    return this.database.transaction(callback);
  }

  /** 登记为 active 且学校启用的学校清单，供逐校清理学校库软删除行。 */
  async activeSchoolIds() {
    const rows = await this.database
      .select({ schoolId: schoolTenants.schoolId })
      .from(schoolTenants)
      .innerJoin(organizations, eq(organizations.id, schoolTenants.schoolId))
      .where(
        and(
          eq(schoolTenants.status, "active"),
          isNull(schoolTenants.deletedAt),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      )
      .orderBy(asc(schoolTenants.schoolId));
    return rows.map((row) => row.schoolId);
  }

  /**
   * 在调用方事务内分批删除公开库超期行：
   * 审计与登录日志按创建时间、已处理待办按更新时间、已读消息按已读时间、
   * 已投递事件按投递时间、软删除行按删除时间。只删终态数据，不碰待处理行。
   */
  async purgePublic(
    tx: RetentionTransaction,
    cutoff: RetentionCutoff,
    batchSize: number,
  ): Promise<PublicPurgeCounts> {
    const counts: PublicPurgeCounts = {
      auditLogs: await this.purgeAudit(tx, cutoff.auditBefore, batchSize),
      loginLogs: await this.purgeLogin(tx, cutoff.loginBefore, batchSize),
      handledTodos: await this.purgeHandledTodos(tx, cutoff, batchSize),
      readNotifications: await this.purgeReadNotifications(
        tx,
        cutoff,
        batchSize,
      ),
      publishedOutboxEvents: await this.purgePublishedOutbox(
        tx,
        cutoff,
        batchSize,
      ),
      softDeletedPublicRows: 0,
    };
    // 软删除过期行：先清可能被引用方，再清被引用方（字典项、待办、消息、事件互不引用，此顺序仅求稳定）。
    counts.softDeletedPublicRows += await this.purgeSoftDeleted(
      tx,
      dictItems,
      cutoff.recycleBefore,
      batchSize,
    );
    counts.softDeletedPublicRows += await this.purgeSoftDeleted(
      tx,
      todos,
      cutoff.recycleBefore,
      batchSize,
    );
    counts.softDeletedPublicRows += await this.purgeSoftDeleted(
      tx,
      notifications,
      cutoff.recycleBefore,
      batchSize,
    );
    counts.softDeletedPublicRows += await this.purgeSoftDeleted(
      tx,
      outboxEvents,
      cutoff.recycleBefore,
      batchSize,
    );
    return counts;
  }

  /** 学校库单表：分批硬删 deleted_at 超期的行（在学校数据源上执行）。 */
  async purgeSchoolTable(
    db: NodePgDatabase,
    table: SoftDeletedTable,
    before: Date,
    batchSize: number,
  ): Promise<number> {
    const deletedAt = table.deletedAt;
    const id = table.id;
    const rows = await db
      .select({ id })
      .from(table)
      .where(and(isNotNull(deletedAt), lt(deletedAt, before)))
      .orderBy(asc(id))
      .limit(batchSize);
    if (!rows.length) return 0;
    await db.delete(table).where(
      sql`${id} IN (${sql.join(
        rows.map((row) => sql`${row.id}`),
        sql`, `,
      )})`,
    );
    return rows.length;
  }

  async audit(tx: RetentionTransaction, input: typeof auditLogs.$inferInsert) {
    return auditWriter.write(tx, input);
  }

  private async purgeAudit(
    tx: RetentionTransaction,
    before: Date,
    batchSize: number,
  ) {
    const rows = await tx
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(lt(auditLogs.createdAt, before))
      .orderBy(asc(auditLogs.createdAt), asc(auditLogs.id))
      .limit(batchSize);
    if (!rows.length) return 0;
    await tx.delete(auditLogs).where(
      inArray(
        auditLogs.id,
        rows.map((row) => row.id),
      ),
    );
    return rows.length;
  }

  private async purgeLogin(
    tx: RetentionTransaction,
    before: Date,
    batchSize: number,
  ) {
    const rows = await tx
      .select({ id: loginLogs.id })
      .from(loginLogs)
      .where(lt(loginLogs.createdAt, before))
      .orderBy(asc(loginLogs.createdAt), asc(loginLogs.id))
      .limit(batchSize);
    if (!rows.length) return 0;
    await tx.delete(loginLogs).where(
      inArray(
        loginLogs.id,
        rows.map((row) => row.id),
      ),
    );
    return rows.length;
  }

  private async purgeHandledTodos(
    tx: RetentionTransaction,
    cutoff: RetentionCutoff,
    batchSize: number,
  ) {
    const rows = await tx
      .select({ id: todos.id })
      .from(todos)
      .where(
        and(
          sql`${todos.status} <> 'pending'`,
          lt(todos.updatedAt, cutoff.todoBefore),
        ),
      )
      .orderBy(asc(todos.updatedAt), asc(todos.id))
      .limit(batchSize);
    if (!rows.length) return 0;
    await tx.delete(todos).where(
      inArray(
        todos.id,
        rows.map((row) => row.id),
      ),
    );
    return rows.length;
  }

  private async purgeReadNotifications(
    tx: RetentionTransaction,
    cutoff: RetentionCutoff,
    batchSize: number,
  ) {
    const rows = await tx
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          isNotNull(notifications.readAt),
          lt(notifications.readAt, cutoff.notificationBefore),
        ),
      )
      .orderBy(asc(notifications.readAt), asc(notifications.id))
      .limit(batchSize);
    if (!rows.length) return 0;
    await tx.delete(notifications).where(
      inArray(
        notifications.id,
        rows.map((row) => row.id),
      ),
    );
    return rows.length;
  }

  private async purgePublishedOutbox(
    tx: RetentionTransaction,
    cutoff: RetentionCutoff,
    batchSize: number,
  ) {
    const rows = await tx
      .select({ id: outboxEvents.id })
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.status, "published"),
          lt(outboxEvents.publishedAt, cutoff.outboxBefore),
        ),
      )
      .orderBy(asc(outboxEvents.publishedAt), asc(outboxEvents.id))
      .limit(batchSize);
    if (!rows.length) return 0;
    await tx.delete(outboxEvents).where(
      inArray(
        outboxEvents.id,
        rows.map((row) => row.id),
      ),
    );
    return rows.length;
  }

  private async purgeSoftDeleted(
    tx: RetentionTransaction,
    table: SoftDeletedTable,
    before: Date,
    batchSize: number,
  ) {
    const deletedAt = table.deletedAt;
    const id = table.id;
    const rows = await tx
      .select({ id })
      .from(table)
      .where(and(isNotNull(deletedAt), lt(deletedAt, before)))
      .orderBy(asc(id))
      .limit(batchSize);
    if (!rows.length) return 0;
    await tx.delete(table).where(
      sql`${id} IN (${sql.join(
        rows.map((row) => sql`${row.id}`),
        sql`, `,
      )})`,
    );
    return rows.length;
  }
}
