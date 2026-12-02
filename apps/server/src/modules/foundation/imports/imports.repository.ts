import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { auditLogs, importBatches } from "../../../schema/public.js";

export type ImportTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
export type ImportBatchRow = typeof importBatches.$inferSelect;

@Injectable()
export class ImportsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  transaction<T>(callback: (tx: ImportTransaction) => Promise<T>) {
    return this.db.transaction(callback);
  }

  async create(
    input: typeof importBatches.$inferInsert,
    tx: ImportTransaction | NodePgDatabase = this.db,
  ) {
    const [row] = await tx.insert(importBatches).values(input).returning();
    if (!row) throw new Error("导入批次创建失败");
    return row;
  }

  async owned(id: string, identityId: string, orgId: string) {
    const [row] = await this.db
      .select()
      .from(importBatches)
      .where(
        and(
          eq(importBatches.id, id),
          eq(importBatches.identityId, identityId),
          eq(importBatches.orgId, orgId),
          isNull(importBatches.deletedAt),
        ),
      );
    return row;
  }

  /** worker 内部按主键读取批次；不复用请求线程的归属过滤。 */
  async byId(id: string) {
    const [row] = await this.db
      .select()
      .from(importBatches)
      .where(and(eq(importBatches.id, id), isNull(importBatches.deletedAt)));
    return row;
  }

  /** worker 结束时锁定批次行，和任务状态一起提交，重复消费不覆盖终态。 */
  async lockById(tx: ImportTransaction, id: string) {
    const [row] = await tx
      .select()
      .from(importBatches)
      .where(and(eq(importBatches.id, id), isNull(importBatches.deletedAt)))
      .for("update");
    return row;
  }

  /** 结束导入：只在 importing 且版本匹配时写入，重复消费不会覆盖终态。 */
  async finish(
    tx: ImportTransaction,
    params: {
      id: string;
      version: number;
      status: "done" | "failed";
      createdCount: number;
      skippedCount: number;
      createdIds: Record<string, string[]>;
      resultFileId: string | null;
      updatedBy: string;
    },
  ) {
    const now = new Date();
    const [row] = await tx
      .update(importBatches)
      .set({
        status: params.status,
        createdCount: params.createdCount,
        skippedCount: params.skippedCount,
        createdIds: params.createdIds,
        resultFileId: params.resultFileId,
        updatedBy: params.updatedBy,
        updatedAt: now,
        version: sql`${importBatches.version} + 1`,
      })
      .where(
        and(
          eq(importBatches.id, params.id),
          eq(importBatches.version, params.version),
          eq(importBatches.status, "importing"),
          isNull(importBatches.deletedAt),
        ),
      )
      .returning();
    return row;
  }

  /** 撤销前锁定批次行，防止并发重复撤销。 */
  async lockOwned(
    tx: ImportTransaction,
    id: string,
    identityId: string,
    orgId: string,
  ) {
    const [row] = await tx
      .select()
      .from(importBatches)
      .where(
        and(
          eq(importBatches.id, id),
          eq(importBatches.identityId, identityId),
          eq(importBatches.orgId, orgId),
          isNull(importBatches.deletedAt),
        ),
      )
      .for("update");
    return row;
  }

  async finishUndo(
    tx: ImportTransaction,
    id: string,
    identityId: string,
    version: number,
  ) {
    const now = new Date();
    const [row] = await tx
      .update(importBatches)
      .set({
        status: "undone",
        undoneBy: identityId,
        undoneAt: now,
        updatedBy: identityId,
        updatedAt: now,
        version: sql`${importBatches.version} + 1`,
      })
      .where(
        and(
          eq(importBatches.id, id),
          eq(importBatches.identityId, identityId),
          eq(importBatches.version, version),
          eq(importBatches.status, "done"),
          isNull(importBatches.deletedAt),
        ),
      )
      .returning();
    return row;
  }

  audit(tx: ImportTransaction, input: typeof auditLogs.$inferInsert) {
    return tx.insert(auditLogs).values(input);
  }

  async markUndone(id: string, identityId: string, version: number) {
    const [row] = await this.db
      .update(importBatches)
      .set({
        status: "undone",
        undoneBy: identityId,
        undoneAt: new Date(),
        updatedBy: identityId,
        updatedAt: new Date(),
        version: sql`${importBatches.version} + 1`,
      })
      .where(
        and(
          eq(importBatches.id, id),
          eq(importBatches.identityId, identityId),
          eq(importBatches.version, version),
          eq(importBatches.status, "done"),
          isNull(importBatches.deletedAt),
        ),
      )
      .returning();
    return row;
  }
}
