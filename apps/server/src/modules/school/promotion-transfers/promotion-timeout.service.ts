import { eq, sql } from "drizzle-orm";
import { promotionTransfers } from "../../../schema/public.js";
import type { NotificationsRepository } from "../../foundation/notifications/index.js";
import type { PromotionTransfersRepository } from "./promotion-transfers.repository.js";

const DAY = 24 * 60 * 60 * 1000;
export const PROMOTION_REMIND_DAYS = 7;
export const PROMOTION_EXPIRE_DAYS = 30;

/** 升学转入超时回收：7 天提醒目标学校，30 天未确认自动关闭并通知原学校发起人。 */
export class PromotionTimeoutService {
  constructor(
    private readonly repository: PromotionTransfersRepository,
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
      new Date(now.getTime() - PROMOTION_REMIND_DAYS * DAY),
    );
    let reminded = 0;
    for (const candidate of rows) {
      if (candidate.remindedAt) continue;
      const done = await this.repository.transaction(async (tx) => {
        const row = await this.repository.lockById(tx, candidate.id);
        if (!row || row.status !== "pending" || row.remindedAt) return false;
        await tx
          .update(promotionTransfers)
          .set({
            remindedAt: now,
            updatedAt: now,
            version: sql`${promotionTransfers.version} + 1`,
          })
          .where(eq(promotionTransfers.id, row.id));
        const approvers = await this.repository.approverIdentities(
          row.toSchoolId,
        );
        for (const approver of approvers)
          await this.notifications.emit(tx, {
            userId: approver.userId,
            identityId: approver.identityId,
            client: "admin",
            category: "system",
            title: `升学转入待确认：${row.studentName}`,
            content: "升学转入已超过 7 天未确认，请及时接收",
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
      new Date(now.getTime() - PROMOTION_EXPIRE_DAYS * DAY),
    );
    let closed = 0;
    for (const candidate of rows) {
      const done = await this.repository.transaction(async (tx) => {
        const row = await this.repository.lockById(tx, candidate.id);
        if (!row || row.status !== "pending") return false;
        await tx
          .update(promotionTransfers)
          .set({
            status: "expired",
            comment: "超过 30 天未确认，系统自动关闭",
            updatedAt: now,
            updatedBy: null,
            version: sql`${promotionTransfers.version} + 1`,
          })
          .where(eq(promotionTransfers.id, row.id));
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
            title: `升学转入已自动关闭：${row.studentName}`,
            content: "对方学校超过 30 天未确认接收，升学转入已自动关闭",
            link: null,
          });
        return true;
      });
      if (done) closed += 1;
    }
    return closed;
  }
}
