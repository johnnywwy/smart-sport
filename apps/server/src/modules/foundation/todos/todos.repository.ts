import { Inject, Injectable } from "@nestjs/common";
import type { TodoListQuery } from "@smart-sport/contracts";
import { and, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { Repository } from "../../../database/repository.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import { type auditLogs, identities, todos } from "../../../schema/public.js";

export type TodoTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
export type TodoRow = typeof todos.$inferSelect;

@Injectable()
export class TodosRepository {
  constructor(@Inject(DRIZZLE) private readonly database: NodePgDatabase) {}
  transaction<T>(callback: (tx: TodoTransaction) => Promise<T>) {
    return this.database.transaction(callback);
  }
  async lockPolicy(tx: TodoTransaction) {
    await tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR SHARE`,
    );
  }
  /**
   * 分发口径：待办归属当前身份所在组织，且当前身份具备 `required_permission`。
   * 身份缺失所需权限时该待办对其不可见，与是否曾经具备无关。
   */
  private dispatchable(orgId: string, permissionKeys: string[]) {
    return and(
      isNull(todos.deletedAt),
      eq(todos.assigneeOrgId, orgId),
      permissionKeys.length
        ? inArray(todos.requiredPermission, permissionKeys)
        : sql`false`,
    );
  }
  async lock(tx: TodoTransaction, id: string) {
    const [row] = await tx
      .select()
      .from(todos)
      .where(and(eq(todos.id, id), isNull(todos.deletedAt)))
      .for("update");
    return row;
  }
  async list(
    orgId: string,
    identityId: string,
    permissionKeys: string[],
    query: TodoListQuery,
  ) {
    const dispatchable = this.dispatchable(orgId, permissionKeys);
    const filter =
      query.tab === "mine"
        ? and(isNull(todos.deletedAt), eq(todos.createdBy, identityId))
        : query.tab === "done"
          ? and(dispatchable, ne(todos.status, "pending"))
          : and(dispatchable, eq(todos.status, "pending"));
    return this.database.transaction(async (tx) => {
      await tx.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`,
      );
      const items = await tx
        .select()
        .from(todos)
        .where(filter)
        .orderBy(desc(todos.createdAt), desc(todos.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize);
      const [total] = await tx
        .select({ value: count() })
        .from(todos)
        .where(filter);
      const [pending] = await tx
        .select({ value: count() })
        .from(todos)
        .where(and(dispatchable, eq(todos.status, "pending")));
      return {
        items,
        total: total?.value ?? 0,
        pendingCount: pending?.value ?? 0,
      };
    });
  }
  async count(orgId: string, identityId: string, permissionKeys: string[]) {
    const dispatchable = this.dispatchable(orgId, permissionKeys);
    return this.database.transaction(async (tx) => {
      await tx.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`,
      );
      const tally = async (where: ReturnType<typeof and>) =>
        (await tx.select({ value: count() }).from(todos).where(where))[0]
          ?.value ?? 0;
      return {
        pending: await tally(and(dispatchable, eq(todos.status, "pending"))),
        done: await tally(and(dispatchable, ne(todos.status, "pending"))),
        mine: await tally(
          and(isNull(todos.deletedAt), eq(todos.createdBy, identityId)),
        ),
      };
    });
  }
  /** 业务模块在同一事务内分发待办；调用方负责权限、范围与业务归属校验。 */
  async create(tx: TodoTransaction, input: typeof todos.$inferInsert) {
    const [row] = await tx.insert(todos).values(input).returning();
    if (!row) throw new Error("待办创建失败");
    return row;
  }
  handle(
    tx: TodoTransaction,
    row: TodoRow,
    actorId: string,
    patch: Pick<
      typeof todos.$inferInsert,
      "status" | "handledBy" | "handledAt" | "comment"
    >,
  ) {
    return new Repository(tx, todos).updateWithVersion(
      { id: row.id, version: row.version, actorId, scope: sql`true` },
      patch,
    );
  }
  /** 处理结果通知发起人：由发起身份解析其账号，避免跨账号错投。 */
  async ownerUserId(tx: TodoTransaction, identityId: string) {
    const [row] = await tx
      .select({ userId: identities.userId })
      .from(identities)
      .where(and(eq(identities.id, identityId), isNull(identities.deletedAt)))
      .limit(1);
    return row?.userId;
  }
  audit(tx: TodoTransaction, value: typeof auditLogs.$inferInsert) {
    return auditWriter.write(tx, value);
  }
}
