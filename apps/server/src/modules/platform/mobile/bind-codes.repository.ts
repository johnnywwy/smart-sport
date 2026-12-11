import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { DRIZZLE } from "../../../database/registry.js";
import { bindCodes } from "../../../schema/public.js";
import type {
  PlatformDb,
  PlatformTransaction,
} from "./mobile-login.repository.js";

/** 绑定码仓储（T-204）：只存哈希，唯一索引保证每学生仅一条未撤销码。 */
@Injectable()
export class BindCodesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: PlatformDb) {}

  /** 当前未撤销且未删的码（可能已过期）。 */
  async findActive(studentIndexId: string) {
    const [row] = await this.db
      .select()
      .from(bindCodes)
      .where(
        and(
          eq(bindCodes.studentIndexId, studentIndexId),
          isNull(bindCodes.deletedAt),
          isNull(bindCodes.revokedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** 未过期且未撤销的码（绑定校验用）。 */
  async findValid(studentIndexId: string, now: Date) {
    const [row] = await this.db
      .select()
      .from(bindCodes)
      .where(
        and(
          eq(bindCodes.studentIndexId, studentIndexId),
          isNull(bindCodes.deletedAt),
          isNull(bindCodes.revokedAt),
          gt(bindCodes.expiresAt, now),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  transaction<T>(callback: (tx: PlatformTransaction) => Promise<T>) {
    return this.db.transaction(callback);
  }

  /** 事务内锁定该学生当前有效码行（未删未撤销），供刷新作废与校验。 */
  async lockActive(tx: PlatformTransaction, studentIndexId: string) {
    const [row] = await tx
      .select()
      .from(bindCodes)
      .where(
        and(
          eq(bindCodes.studentIndexId, studentIndexId),
          isNull(bindCodes.deletedAt),
          isNull(bindCodes.revokedAt),
        ),
      )
      .orderBy(sql`${bindCodes.createdAt} DESC`)
      .limit(1)
      .for("update");
    return row ?? null;
  }

  /** 刷新：作废旧码（已撤销的不重复处理）后写入新哈希行。 */
  async replaceActive(
    tx: PlatformTransaction,
    studentIndexId: string,
    codeHash: string,
    expiresAt: Date,
    actorId: string,
  ) {
    const old = await this.lockActive(tx, studentIndexId);
    if (old) {
      await tx
        .update(bindCodes)
        .set({
          revokedAt: new Date(),
          version: sql`${bindCodes.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(eq(bindCodes.id, old.id));
    }
    const [row] = await tx
      .insert(bindCodes)
      .values({
        id: v7(),
        studentIndexId,
        codeHash,
        expiresAt,
        createdBy: actorId,
        updatedBy: actorId,
      })
      .returning();
    return row;
  }
}
