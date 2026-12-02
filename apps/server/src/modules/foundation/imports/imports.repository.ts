import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { auditLogs, importBatches } from "../../../schema/public.js";

export type ImportTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];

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
