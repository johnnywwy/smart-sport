import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { DRIZZLE } from "../../../database/registry.js";
import { guardianLinks } from "../../../schema/public.js";
import { studentIndex } from "../../../schema/student-index.js";
import type {
  PlatformDb,
  PlatformTransaction,
} from "./mobile-login.repository.js";

/** 监护关系仓储（T-204）：每孩未解除上限 4 条由绑定入口校验，这里只做计数与查询。 */
@Injectable()
export class GuardianLinksRepository {
  constructor(@Inject(DRIZZLE) private readonly db: PlatformDb) {}

  /** 某学生当前有效的家长数（未软删且未解绑）。 */
  async countActiveForStudent(studentIndexId: string): Promise<number> {
    const rows = await this.db
      .select({ id: guardianLinks.id })
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.studentIndexId, studentIndexId),
          isNull(guardianLinks.deletedAt),
          isNull(guardianLinks.revokedAt),
        ),
      );
    return rows.length;
  }

  /** 家长账号与某学生之间未删除的关系（已解绑的也返回，供重复绑定判断）。 */
  async findByUserAndStudent(userId: string, studentIndexId: string) {
    const [row] = await this.db
      .select()
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.userId, userId),
          eq(guardianLinks.studentIndexId, studentIndexId),
          isNull(guardianLinks.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** 某家长绑定的全部未解绑孩子（按学生索引返回，学校归属由调用方现算）。 */
  async listActiveForUser(userId: string) {
    return this.db
      .select()
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.userId, userId),
          isNull(guardianLinks.deletedAt),
          isNull(guardianLinks.revokedAt),
        ),
      );
  }

  transaction<T>(callback: (tx: PlatformTransaction) => Promise<T>) {
    return this.db.transaction(callback);
  }

  /** 事务内锁定学生索引行：同一孩子的绑定串行化，保证“最多 4 位家长”上限不被并发突破。 */
  async lockStudentIndex(tx: PlatformTransaction, studentIndexId: string) {
    const [row] = await tx
      .select({ id: studentIndex.id })
      .from(studentIndex)
      .where(eq(studentIndex.id, studentIndexId))
      .for("update");
    return row ?? null;
  }

  /** 事务内锁定同家长同学生未删关系（含已解绑），供绑定幂等与解绑。 */
  async lockRelation(
    tx: PlatformTransaction,
    userId: string,
    studentIndexId: string,
  ) {
    const [row] = await tx
      .select()
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.userId, userId),
          eq(guardianLinks.studentIndexId, studentIndexId),
          isNull(guardianLinks.deletedAt),
        ),
      )
      .limit(1)
      .for("update");
    return row ?? null;
  }

  /** 事务内计数有效家长数（绑定上限校验须在同一事务锁定后做）。 */
  async countActiveInTransaction(
    tx: PlatformTransaction,
    studentIndexId: string,
  ): Promise<number> {
    const rows = await tx
      .select({ id: guardianLinks.id })
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.studentIndexId, studentIndexId),
          isNull(guardianLinks.deletedAt),
          isNull(guardianLinks.revokedAt),
        ),
      );
    return rows.length;
  }

  async insertLink(
    tx: PlatformTransaction,
    input: {
      userId: string;
      studentIndexId: string;
      relation: "father" | "mother" | "other";
      actorId: string;
    },
  ) {
    const [row] = await tx
      .insert(guardianLinks)
      .values({
        id: v7(),
        userId: input.userId,
        studentIndexId: input.studentIndexId,
        relation: input.relation,
        verifiedAt: new Date(),
        createdBy: input.actorId,
        updatedBy: input.actorId,
      })
      .returning();
    return row;
  }

  /** 解绑：只写 revokedAt，不软删，保留审计可追溯。 */
  async revokeLink(
    tx: PlatformTransaction,
    id: string,
    version: number,
    actorId: string,
  ) {
    const [row] = await tx
      .update(guardianLinks)
      .set({
        revokedAt: new Date(),
        version: sql`${guardianLinks.version} + 1`,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .where(
        and(
          eq(guardianLinks.id, id),
          eq(guardianLinks.version, version),
          isNull(guardianLinks.deletedAt),
          isNull(guardianLinks.revokedAt),
        ),
      )
      .returning();
    return row ?? null;
  }

  /** 已解绑关系重新绑定时复活原行（唯一索引只约束未删行，复用同行避免多行冲突）。 */
  async reviveLink(
    tx: PlatformTransaction,
    id: string,
    version: number,
    relation: "father" | "mother" | "other",
    actorId: string,
  ) {
    const [row] = await tx
      .update(guardianLinks)
      .set({
        relation,
        verifiedAt: new Date(),
        revokedAt: null,
        version: sql`${guardianLinks.version} + 1`,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .where(
        and(
          eq(guardianLinks.id, id),
          eq(guardianLinks.version, version),
          isNull(guardianLinks.deletedAt),
        ),
      )
      .returning();
    return row ?? null;
  }
}
