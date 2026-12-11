import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { v7 } from "uuid";
import { DRIZZLE } from "../../../database/registry.js";
import { studentLogins } from "../../../schema/public.js";

/** 平台库连接类型：与现有平台仓储一致的 Drizzle 节点 PG 客户端。 */
export type PlatformDb = NodePgDatabase<Record<string, never>>;
/** 事务类型：同步写入必须与 outbox 消费回执同提交。 */
export type PlatformTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];

export type StudentLoginSyncValues = {
  schoolId: string;
  studentNo: string;
  userId: string;
  actorId: string | null;
};

/**
 * 学生登录映射仓储（T-204）。
 * 登录发生在选身份之前，只能查平台库；school_id + student_no 精确定位。
 */
@Injectable()
export class MobileLoginRepository {
  constructor(@Inject(DRIZZLE) private readonly db: PlatformDb) {}

  /** 按学校 + 学号查映射（登录用；学号已由调用方 trim）。只有 ready 状态可登录。 */
  async findBySchoolAndNo(schoolId: string, studentNo: string) {
    const [row] = await this.db
      .select()
      .from(studentLogins)
      .where(
        and(
          eq(studentLogins.schoolId, schoolId),
          eq(studentLogins.studentNo, studentNo),
          eq(studentLogins.syncState, "ready"),
          isNull(studentLogins.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** 按学生索引查未删除映射（转学/学号同步用）。 */
  async findByStudentIndex(studentIndexId: string) {
    const [row] = await this.db
      .select()
      .from(studentLogins)
      .where(
        and(
          eq(studentLogins.studentIndexId, studentIndexId),
          isNull(studentLogins.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** 事务内按学生索引锁定全部历史映射（含已软删），供同步幂等 upsert。 */
  async lockAllByStudentIndex(tx: PlatformTransaction, studentIndexId: string) {
    return tx
      .select()
      .from(studentLogins)
      .where(eq(studentLogins.studentIndexId, studentIndexId))
      .orderBy(desc(studentLogins.updatedAt), desc(studentLogins.id))
      .for("update");
  }

  /**
   * 同步一条登录映射：优先复用该学生索引已有的任意一行（含软删/stale）；
   * 无历史行时新建。学号统一 trim 后保存。
   * 返回 sync_state=fixed 为 ready 一行；冲突行（同校同号被他人占用时）
   * 只标记 stale，不覆盖他人映射，由调用方决定是否整批失败。
   */
  async syncLogin(
    tx: PlatformTransaction,
    studentIndexId: string,
    values: StudentLoginSyncValues,
  ) {
    const studentNo = values.studentNo.trim();
    const rows = await this.lockAllByStudentIndex(tx, studentIndexId);
    const target = rows[0];
    // 同校同学号是否已被其他学生索引占用（未删除）。
    const [conflict] = await tx
      .select({
        id: studentLogins.id,
        studentIndexId: studentLogins.studentIndexId,
      })
      .from(studentLogins)
      .where(
        and(
          eq(studentLogins.schoolId, values.schoolId),
          eq(studentLogins.studentNo, studentNo),
          isNull(studentLogins.deletedAt),
        ),
      )
      .limit(1)
      .for("update");
    if (conflict && conflict.studentIndexId !== studentIndexId) {
      // 学号被他人占用：本学生映射标记 stale，禁止登录，等业务侧修正学号。
      if (target) {
        await tx
          .update(studentLogins)
          .set({
            syncState: "stale",
            version: sql`${studentLogins.version} + 1`,
            updatedAt: new Date(),
            updatedBy: values.actorId,
          })
          .where(eq(studentLogins.id, target.id));
      }
      return { state: "stale" as const, conflictId: conflict.id };
    }
    if (!target) {
      await tx.insert(studentLogins).values({
        id: v7(),
        schoolId: values.schoolId,
        studentNo,
        userId: values.userId,
        studentIndexId,
        syncState: "ready",
        createdBy: values.actorId,
        updatedBy: values.actorId,
      });
      return { state: "ready" as const, conflictId: null };
    }
    await tx
      .update(studentLogins)
      .set({
        schoolId: values.schoolId,
        studentNo,
        userId: values.userId,
        syncState: "ready",
        deletedAt: null,
        version: sql`${studentLogins.version} + 1`,
        updatedAt: new Date(),
        updatedBy: values.actorId,
      })
      .where(eq(studentLogins.id, target.id));
    // 同学生如有多行历史（理论上不应出现），其余行一律软删，避免多映射可登录。
    for (const extra of rows.slice(1)) {
      if (!extra.deletedAt) {
        await tx
          .update(studentLogins)
          .set({
            syncState: "stale",
            deletedAt: new Date(),
            version: sql`${studentLogins.version} + 1`,
            updatedAt: new Date(),
            updatedBy: values.actorId,
          })
          .where(eq(studentLogins.id, extra.id));
      }
    }
    return { state: "ready" as const, conflictId: null };
  }

  /** 学生已不存在/索引已删时，把该索引全部映射标记 stale 并软删。 */
  async markStaleByStudentIndex(
    tx: PlatformTransaction,
    studentIndexId: string,
    actorId: string | null,
  ) {
    const rows = await this.lockAllByStudentIndex(tx, studentIndexId);
    for (const row of rows) {
      if (!row.deletedAt) {
        await tx
          .update(studentLogins)
          .set({
            syncState: "stale",
            deletedAt: new Date(),
            version: sql`${studentLogins.version} + 1`,
            updatedAt: new Date(),
            updatedBy: actorId,
          })
          .where(eq(studentLogins.id, row.id));
      }
    }
    return rows.length;
  }

  /** 按账号查该账号的学生登录映射（学生本人查自己的绑定码用）。 */
  async findByUser(userId: string) {
    const [row] = await this.db
      .select()
      .from(studentLogins)
      .where(
        and(
          eq(studentLogins.userId, userId),
          eq(studentLogins.syncState, "ready"),
          isNull(studentLogins.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }
}
