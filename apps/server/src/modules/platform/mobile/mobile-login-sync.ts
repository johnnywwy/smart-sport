import type { PlatformTransaction } from "./mobile-login.repository.js";
import { MobileLoginRepository } from "./mobile-login.repository.js";

/**
 * 同数据源直写同步：学生修改/转学/升学在平台库同一事务内调用，
 * 与业务写入同提交，不依赖 worker 延迟；跨数据源场景由 outbox 消费者兜底。
 * 仅当索引已回填 user_id 时才建映射，学生账号未生成时返回 pending_account。
 */
export async function syncStudentLoginInTransaction(
  tx: PlatformTransaction,
  input: {
    studentIndexId: string;
    schoolId: string;
    studentNo: string;
    userId: string | null;
    actorId: string | null;
  },
) {
  const repository = new MobileLoginRepository(tx as never);
  if (!input.userId) {
    await repository.markStaleByStudentIndex(
      tx,
      input.studentIndexId,
      input.actorId,
    );
    return { state: "pending_account" as const };
  }
  const result = await repository.syncLogin(tx, input.studentIndexId, {
    schoolId: input.schoolId,
    studentNo: input.studentNo,
    userId: input.userId,
    actorId: input.actorId,
  });
  return { state: result.state };
}
