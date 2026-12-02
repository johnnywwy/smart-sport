import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { auditLogs, exportRequests } from "../../../schema/public.js";

export type ExportTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
export type ExportRequestRow = typeof exportRequests.$inferSelect;

@Injectable()
export class ExportsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  transaction<T>(callback: (tx: ExportTransaction) => Promise<T>) {
    return this.db.transaction(callback);
  }

  async createRequest(
    tx: ExportTransaction,
    input: typeof exportRequests.$inferInsert,
  ) {
    const [row] = await tx.insert(exportRequests).values(input).returning();
    if (!row) throw new Error("导出请求创建失败");
    return row;
  }

  /** worker 内部按主键读取请求；不复用请求线程的归属过滤。 */
  async requestById(id: string) {
    const [row] = await this.db
      .select()
      .from(exportRequests)
      .where(and(eq(exportRequests.id, id), isNull(exportRequests.deletedAt)));
    return row;
  }

  async lockRequestById(tx: ExportTransaction, id: string) {
    const [row] = await tx
      .select()
      .from(exportRequests)
      .where(and(eq(exportRequests.id, id), isNull(exportRequests.deletedAt)))
      .for("update");
    return row;
  }

  /** 结束导出：只在 queued/running 且版本匹配时写入，重复消费不覆盖终态。 */
  async finishRequest(
    tx: ExportTransaction,
    params: {
      id: string;
      version: number;
      status: "done" | "failed";
      fileId: string | null;
      rowCount: number;
      updatedBy: string;
    },
  ) {
    const now = new Date();
    const [row] = await tx
      .update(exportRequests)
      .set({
        status: params.status,
        fileId: params.fileId,
        rowCount: params.rowCount,
        updatedBy: params.updatedBy,
        updatedAt: now,
        version: sql`${exportRequests.version} + 1`,
      })
      .where(
        and(
          eq(exportRequests.id, params.id),
          eq(exportRequests.version, params.version),
          isNull(exportRequests.deletedAt),
        ),
      )
      .returning();
    return row;
  }

  audit(tx: ExportTransaction, input: typeof auditLogs.$inferInsert) {
    return tx.insert(auditLogs).values(input);
  }
}
