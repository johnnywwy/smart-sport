import { eq, sql } from "drizzle-orm";
import { transferRequests } from "../../../schema/public.js";
import type { NotificationsRepository } from "../../foundation/notifications/index.js";
import type { TransfersRepository } from "./transfers.repository.js";

const DAY = 24 * 60 * 60 * 1000;
/** 转学待办 7 天未处理提醒原学校；30 天未处理自动关闭并通知发起方。 */
export const TRANSFER_REMIND_DAYS = 7;
export const TRANSFER_EXPIRE_DAYS = 30;

export class TransferTimeoutService {
  constructor(
    private readonly repository: TransfersRepository,
    private readonly notifications: NotificationsRepository,
  ) {}

  async reconcile(now = new Date()) {
    return {
      reminded: await this.remind(now),
      closed: await this.close(now),
    };
  }

  private async remind(now: Date) {
    const rows = await this.repository.pendingBefore(
      new Date(now.getTime() - TRANSFER_REMIND_DAYS * DAY),
    );
    let reminded = 0;
    for (const candidate of rows) {
      if (candidate.remindedAt) continue;
      const done = await this.repository.transaction(async (tx) => {
        const row = await this.repository.lockById(tx, candidate.id);
        if (!row || row.status !== "pending" || row.remindedAt) return false;
        await tx
          .update(transferRequests)
          .set({
            remindedAt: now,
            updatedAt: now,
            version: sql`${transferRequests.version} + 1`,
          })
          .where(eq(transferRequests.id, row.id));
        const approvers = await this.repository.approverIdentities(
          row.fromSchoolId,
        );
        for (const approver of approvers)
          await this.notifications.emit(tx, {
            userId: approver.userId,
            identityId: approver.identityId,
            client: "admin",
            category: "system",
            title: `转学申请待处理：${row.studentName}`,
            content: "转学申请已超过 7 天未处理，请及时确认",
            link: null,
          });
        return true;
      });
      if (done) reminded += 1;
    }
    return reminded;
  }

  private async close(now: Date) {
    const rows = await this.repository.pendingBefore(
      new Date(now.getTime() - TRANSFER_EXPIRE_DAYS * DAY),
    );
    let closed = 0;
    for (const candidate of rows) {
      const done = await this.repository.transaction(async (tx) => {
        const row = await this.repository.lockById(tx, candidate.id);
        if (!row || row.status !== "pending") return false;
        await tx
          .update(transferRequests)
          .set({
            status: "expired",
            comment: "超过 30 天未确认，系统自动关闭",
            updatedAt: now,
            updatedBy: null,
            version: sql`${transferRequests.version} + 1`,
          })
          .where(eq(transferRequests.id, row.id));
        if (row.todoId)
          await tx.execute(
            sql`UPDATE public.todos SET status='cancelled', version=version+1, updated_at=${now} WHERE id=${row.todoId} AND status='pending'`,
          );
        const userId = await this.repository.ownerUserId(
          tx,
          row.requesterIdentityId,
        );
        if (userId)
          await this.notifications.emit(tx, {
            userId,
            identityId: row.requesterIdentityId,
            client: "admin",
            category: "system",
            title: `转学申请已自动关闭：${row.studentName}`,
            content: "原学校超过 30 天未确认，申请已自动关闭",
            link: null,
          });
        return true;
      });
      if (done) closed += 1;
    }
    return closed;
  }
}
