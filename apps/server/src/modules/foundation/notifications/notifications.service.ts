import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type NotificationCategory,
  type NotificationClient,
  type NotificationListQuery,
  notificationSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { OutboxService } from "../outbox/index.js";
import {
  type NotificationRow,
  NotificationsRepository,
  type NotificationTransaction,
} from "./notifications.repository.js";

const toResponse = (row: NotificationRow) =>
  notificationSchema.parse({
    id: row.id,
    category: row.category,
    title: row.title,
    content: row.content,
    link: row.link,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  });

/**
 * 站内消息为身份级登录全局功能：只读本人账号当前身份可见的消息，
 * 没有跨账号代查入口；其他模块复用 `emit`/`email` 在业务事务内登记。
 */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(NotificationsRepository)
    private readonly repository: NotificationsRepository,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService | undefined,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  async list(actor: IdentityContext, query: NotificationListQuery) {
    const { context, revision } = await this.snapshot(actor);
    const result = await this.repository.list(
      context.userId,
      context.client,
      context.identityId,
      query,
    );
    await this.current(revision);
    return {
      items: result.items.map(toResponse),
      total: result.total,
      unreadCount: result.unreadCount,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** 重复标记已读返回当前行，不重复递增版本或写审计。 */
  read(actor: IdentityContext, id: string) {
    return this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const { context } = await this.snapshot(actor);
      const row = await this.repository.lock(
        tx,
        id.toLowerCase(),
        context.userId,
        context.client,
        context.identityId,
      );
      if (!row) throw new ApiException(90004);
      if (row.readAt) return toResponse(row);
      return toResponse(
        await this.repository.markRead(tx, row, context.userId),
      );
    });
  }

  readAll(actor: IdentityContext) {
    return this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const { context } = await this.snapshot(actor);
      return {
        updated: await this.repository.markAllRead(
          tx,
          context.userId,
          context.client,
          context.identityId,
          context.userId,
        ),
      };
    });
  }

  /** 业务模块先验证业务权限与范围；消息登记与业务写入共用同一事务。 */
  emit(
    tx: NotificationTransaction,
    actorId: string | null,
    input: {
      userId: string;
      identityId: string | null;
      client: NotificationClient;
      category: NotificationCategory;
      title: string;
      content: string;
      link?: string | null;
      dedupeKey?: string | null;
    },
  ) {
    return this.repository.emit(tx, {
      ...input,
      link: input.link ?? null,
      dedupeKey: input.dedupeKey ?? null,
      createdBy: actorId,
      updatedBy: actorId,
    });
  }

  /**
   * 邮件作为第二通道：同一事务只为每个收件人登记一次待发件并追加投递事件，
   * 真正发送由 worker 消费；`dedupeKey` 让可重算的任务天然幂等。
   */
  async email(
    tx: NotificationTransaction,
    input: {
      userId: string;
      identityId: string | null;
      schoolId: string | null;
      toEmail: string;
      subject: string;
      body: string;
      dedupeKey: string;
      actorId: string | null;
    },
  ) {
    const row = await this.repository.queueEmail(tx, {
      userId: input.userId,
      identityId: input.identityId,
      toEmail: input.toEmail,
      subject: input.subject,
      body: input.body,
      dedupeKey: input.dedupeKey,
      status: "queued",
      createdBy: input.actorId,
      updatedBy: input.actorId,
    });
    if (!row) return undefined;
    await this.outbox.append(
      tx,
      {
        topic: "message.email.requested",
        schoolId: input.schoolId,
        payload: { recordId: row.id, version: 0 },
      },
      input.actorId,
    );
    return row;
  }

  private async snapshot(actor: IdentityContext) {
    if (!this.contexts) throw new ApiException(10005);
    const snapshot = await this.contexts.loadSnapshot(
      actor.identityId,
      actor.client,
    );
    if (
      snapshot.context.userId !== actor.userId ||
      snapshot.context.tokenVersion !== actor.tokenVersion
    )
      throw new ApiException(10005);
    return snapshot;
  }

  private async current(revision: string) {
    if (!this.contexts) return;
    if (!(await this.contexts.isCurrent(revision)))
      throw new ServiceUnavailableException("身份权限正在变更，请重试");
  }
}
