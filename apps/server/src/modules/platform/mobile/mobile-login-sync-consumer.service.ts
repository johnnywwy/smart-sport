import { idSchema, outboxEventInputSchema } from "@smart-sport/contracts";
import { and, eq } from "drizzle-orm";
import type {
  SchoolDatabase,
  TenantService,
} from "../../../infra/tenant/index.js";
import { studentIndex } from "../../../schema/student-index.js";
import type {
  OutboxEvent,
  OutboxTransaction,
} from "../../foundation/outbox/index.js";
import {
  MobileLoginRepository,
  type PlatformDb,
} from "./mobile-login.repository.js";

/**
 * 学生登录映射同步消费者（T-204）。
 *
 * 事件只携带学生索引 ID 与学生行版本，不含学号明文；
 * 消费者按索引现查当前学校与学生行，回查学校库取最新学号，
 * 因此连续改学号、转学、升学等乱序事件最终都会收敛到最新状态，
 * 不需要按序处理，也不会因事件延迟读到过期学号。
 * 索引尚未回填 user_id（学生账号还没生成，见 T-207）时跳过建映射；
 * 学生行已删除或索引已删除时，把既有映射标记 stale 并软删，禁止登录。
 */
export class MobileLoginSyncConsumer {
  constructor(
    private readonly tenants: TenantService,
    private readonly platformDb: PlatformDb,
  ) {}

  async handle(tx: OutboxTransaction, event: OutboxEvent) {
    const parsed = outboxEventInputSchema.parse({
      topic: event.topic,
      schoolId: event.schoolId,
      payload: event.payload,
    });
    const studentIndexId = idSchema.parse(parsed.payload.recordId);
    const repository = new MobileLoginRepository(this.platformDb);
    // 事务内锁定索引行，避免与正在迁移索引的转学/升学事务交叉读到半更新状态。
    const [index] = await tx
      .select()
      .from(studentIndex)
      .where(eq(studentIndex.id, studentIndexId))
      .for("update");
    if (!index || index.deletedAt) {
      await repository.markStaleByStudentIndex(tx, studentIndexId, null);
      return { state: "stale" as const };
    }
    if (!index.userId) {
      // 学生账号尚未生成（T-207），没有可登录的账号；已有映射一并失效。
      await repository.markStaleByStudentIndex(tx, studentIndexId, null);
      return { state: "pending_account" as const };
    }
    let school: SchoolDatabase;
    try {
      school = await this.tenants.forSchool(index.schoolId);
    } catch {
      // 学校登记不可用（已停用/未建库）：先置 stale，等事件重试自然收敛，不误放行登录。
      throw new Error("学校登记暂不可用，登录映射同步将重试");
    }
    const [student] = await school.db
      .select({
        id: school.t.students.id,
        studentNo: school.t.students.studentNo,
        deletedAt: school.t.students.deletedAt,
      })
      .from(school.t.students)
      .where(
        and(
          eq(school.t.students.id, index.studentId),
          eq(school.t.students.studentIndexId, studentIndexId),
        ),
      )
      .limit(1);
    if (!student || student.deletedAt) {
      await repository.markStaleByStudentIndex(tx, studentIndexId, null);
      return { state: "stale" as const };
    }
    const result = await repository.syncLogin(tx, studentIndexId, {
      schoolId: index.schoolId,
      studentNo: student.studentNo,
      userId: index.userId,
      actorId: null,
    });
    return { state: result.state };
  }
}
