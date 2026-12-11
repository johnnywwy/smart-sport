import { Inject, Injectable } from "@nestjs/common";
import type {
  NotificationClient,
  NotificationListQuery,
} from "@smart-sport/contracts";
import { and, count, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { Repository } from "../../../database/repository.js";
import { emailMessages, notifications } from "../../../schema/public.js";

export type NotificationTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
export type NotificationRow = typeof notifications.$inferSelect;
export type EmailMessageRow = typeof emailMessages.$inferSelect;

@Injectable()
export class NotificationsRepository {
  constructor(@Inject(DRIZZLE) private readonly database: NodePgDatabase) {}
  transaction<T>(callback: (tx: NotificationTransaction) => Promise<T>) {
    return this.database.transaction(callback);
  }
  async lockPolicy(tx: NotificationTransaction) {
    await tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR SHARE`,
    );
  }
  /** 账号级消息对所有身份可见；定向消息只对指定身份可见。 */
  private visible(
    userId: string,
    client: NotificationClient,
    identityId: string,
  ) {
    return and(
      eq(notifications.userId, userId),
      eq(notifications.client, client),
      or(
        isNull(notifications.identityId),
        eq(notifications.identityId, identityId),
      ),
      isNull(notifications.deletedAt),
    );
  }
  async list(
    userId: string,
    client: NotificationClient,
    identityId: string,
    query: NotificationListQuery,
  ) {
    const owner = this.visible(userId, client, identityId);
    return this.database.transaction(async (tx) => {
      await tx.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`,
      );
      const filter = and(
        owner,
        query.unread ? isNull(notifications.readAt) : undefined,
      );
      const items = await tx
        .select()
        .from(notifications)
        .where(filter)
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize);
      const [total] = await tx
        .select({ value: count() })
        .from(notifications)
        .where(filter);
      const [unread] = await tx
        .select({ value: count() })
        .from(notifications)
        .where(and(owner, isNull(notifications.readAt)));
      return {
        items,
        total: total?.value ?? 0,
        unreadCount: unread?.value ?? 0,
      };
    });
  }
  async lock(
    tx: NotificationTransaction,
    id: string,
    userId: string,
    client: NotificationClient,
    identityId: string,
  ) {
    const [row] = await tx
      .select()
      .from(notifications)
      .where(
        and(eq(notifications.id, id), this.visible(userId, client, identityId)),
      )
      .for("update");
    return row;
  }
  markRead(tx: NotificationTransaction, row: NotificationRow, actorId: string) {
    return new Repository(tx, notifications).updateWithVersion(
      { id: row.id, version: row.version, actorId, scope: sql`true` },
      { readAt: new Date() },
    );
  }
  async markAllRead(
    tx: NotificationTransaction,
    userId: string,
    client: NotificationClient,
    identityId: string,
    actorId: string,
  ) {
    const rows = await tx
      .update(notifications)
      .set({
        readAt: sql`now()`,
        updatedAt: sql`now()`,
        updatedBy: actorId,
        version: sql`${notifications.version}+1`,
      })
      .where(
        and(
          this.visible(userId, client, identityId),
          isNull(notifications.readAt),
        ),
      )
      .returning({ id: notifications.id });
    return rows.length;
  }
  /** 业务模块在同一事务内登记消息；调用方负责业务权限与归属。带去重键时冲突即跳过返回空。 */
  async emit(
    tx: NotificationTransaction,
    input: typeof notifications.$inferInsert,
  ) {
    if (input.dedupeKey) {
      const [row] = await tx
        .insert(notifications)
        .values(input)
        .onConflictDoNothing()
        .returning();
      return row;
    }
    const [row] = await tx.insert(notifications).values(input).returning();
    if (!row) throw new Error("消息登记失败");
    return row;
  }
  async queueEmail(
    tx: NotificationTransaction,
    input: typeof emailMessages.$inferInsert,
  ) {
    const [row] = await tx
      .insert(emailMessages)
      .values(input)
      .onConflictDoNothing()
      .returning();
    return row;
  }
}

/**
 * 邮件投递消费者只操作传入的事务与整行记录，不持有连接，
 * 便于 worker 直接构造并复用同一套加锁与版本写入规则。
 */
export class EmailMessagesDao {
  async lock(tx: NotificationTransaction, id: string) {
    const [row] = await tx
      .select()
      .from(emailMessages)
      .where(and(eq(emailMessages.id, id), isNull(emailMessages.deletedAt)))
      .for("update");
    return row;
  }
  markSent(tx: NotificationTransaction, row: EmailMessageRow) {
    return new Repository(tx, emailMessages).updateWithVersion(
      { id: row.id, version: row.version, actorId: null, scope: sql`true` },
      { status: "sent", sentAt: new Date(), attempts: row.attempts + 1 },
    );
  }
  /** 未配置邮件通道属于终态：标记失败并允许相同去重键在配置后重新登记。 */
  markNotConfigured(tx: NotificationTransaction, row: EmailMessageRow) {
    return new Repository(tx, emailMessages).updateWithVersion(
      { id: row.id, version: row.version, actorId: null, scope: sql`true` },
      {
        status: "failed",
        lastError: "mail_not_configured",
        attempts: row.attempts + 1,
      },
    );
  }
}
