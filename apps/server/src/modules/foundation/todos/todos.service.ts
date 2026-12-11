import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type TodoApprove,
  type TodoListQuery,
  type TodoReject,
  type TodoType,
  todoSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { NotificationsService } from "../notifications/index.js";
import { NumbersService } from "../numbers/index.js";
import {
  type TodoRow,
  TodosRepository,
  type TodoTransaction,
} from "./todos.repository.js";

const toResponse = (
  row: TodoRow,
  actor: Pick<IdentityContext, "orgId" | "permissions">,
) =>
  todoSchema.parse({
    id: row.id,
    no: row.no,
    type: row.type,
    title: row.title,
    status: row.status,
    requiredPermission: row.requiredPermission,
    refType: row.refType,
    refId: row.refId,
    payload: row.payload,
    handledBy: row.handledBy,
    handledAt: row.handledAt ? row.handledAt.toISOString() : null,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
    version: row.version,
    allowedActions:
      row.status === "pending" &&
      row.assigneeOrgId === actor.orgId &&
      actor.permissions.has(row.requiredPermission)
        ? (["approve", "reject"] as const)
        : [],
  });

/**
 * 待办按组织 + 所需权限分发，没有多级审批流：
 * 同组织任一具备权限的身份处理一次即终结，处理结果通知发起人并写审计。
 */
export type TodoDecision = {
  status: "approved" | "rejected";
  comment: string | null;
};
/**
 * 业务处理钩子：待办被处理时由业务模块在同一事务里完成真正的业务动作
 * （例如转学确认），失败则整体回滚，待办状态不会被单独改写。
 */
export type TodoHandler = (
  tx: TodoTransaction,
  row: TodoRow,
  decision: TodoDecision,
  actor: IdentityContext,
) => Promise<void>;

@Injectable()
export class TodosService {
  private readonly handlers = new Map<TodoType, TodoHandler>();

  constructor(
    @Inject(TodosRepository)
    private readonly repository: TodosRepository,
    @Optional()
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService | undefined,
    @Inject(NumbersService) private readonly numbers: NumbersService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  registerHandler(type: TodoType, handler: TodoHandler) {
    this.handlers.set(type, handler);
  }

  async list(actor: IdentityContext, query: TodoListQuery) {
    const { context, revision } = await this.snapshot(actor);
    const result = await this.repository.list(
      context.orgId,
      context.identityId,
      [...context.permissions.keys()],
      query,
    );
    await this.current(revision);
    return {
      items: result.items.map((row) => toResponse(row, context)),
      total: result.total,
      pendingCount: result.pendingCount,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async count(actor: IdentityContext) {
    const { context, revision } = await this.snapshot(actor);
    const result = await this.repository.count(
      context.orgId,
      context.identityId,
      [...context.permissions.keys()],
    );
    await this.current(revision);
    return result;
  }

  approve(actor: IdentityContext, id: string, input: TodoApprove) {
    return this.decide(actor, id, input.version, "approved", input.comment);
  }

  reject(actor: IdentityContext, id: string, input: TodoReject) {
    return this.decide(actor, id, input.version, "rejected", input.comment);
  }

  private decide(
    actor: IdentityContext,
    id: string,
    version: number,
    status: "approved" | "rejected",
    comment: string | null | undefined,
  ) {
    return this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const { context } = await this.snapshot(actor);
      const row = await this.repository.lock(tx, id.toLowerCase());
      // 非本组织待办按 404 处理，不泄露其他组织的待办是否存在。
      if (!row || row.assigneeOrgId !== context.orgId)
        throw new ApiException(90004);
      if (!context.permissions.has(row.requiredPermission))
        throw new ApiException(11101);
      if (row.version !== version) throw new ApiException(90002);
      if (row.status !== "pending")
        throw new ApiException(row.status === "expired" ? 20402 : 20401);
      const updated = await this.repository.handle(
        tx,
        row,
        context.identityId,
        {
          status,
          handledBy: context.identityId,
          handledAt: new Date(),
          comment: comment ?? null,
        },
      );
      await this.repository.audit(tx, {
        userId: context.userId,
        identityId: context.identityId,
        orgId: context.orgId,
        action: status === "approved" ? "todo.approve" : "todo.reject",
        targetType: "todo",
        targetId: row.id,
        changes: { status: [row.status, status], comment: comment ?? null },
        createdAt: new Date(),
      });
      // 业务钩子自己负责结果通知；通用待办才由这里通知发起人。
      const handler = this.handlers.get(row.type);
      if (handler)
        await handler(tx, row, { status, comment: comment ?? null }, context);
      else await this.notifyInitiator(tx, row, status, comment ?? null);
      return toResponse(updated, context);
    });
  }

  /**
   * 业务模块在自己的事务里直接终结待办；不触发业务钩子，避免与业务入口回环。
   * 仅处理仍处于 pending 的待办，已完成的不重复改写。
   */
  async complete(
    tx: TodoTransaction,
    id: string,
    decision: {
      status: "approved" | "rejected" | "cancelled";
      comment: string | null;
      actor: IdentityContext;
    },
  ) {
    const row = await this.repository.lock(tx, id.toLowerCase());
    if (!row || row.status !== "pending") return undefined;
    const updated = await this.repository.handle(
      tx,
      row,
      decision.actor.identityId,
      {
        status: decision.status,
        handledBy:
          decision.status === "cancelled" ? null : decision.actor.identityId,
        handledAt: decision.status === "cancelled" ? null : new Date(),
        comment: decision.comment,
      },
    );
    await this.repository.audit(tx, {
      userId: decision.actor.userId,
      identityId: decision.actor.identityId,
      orgId: decision.actor.orgId,
      action:
        decision.status === "cancelled"
          ? "todo.cancel"
          : decision.status === "approved"
            ? "todo.approve"
            : "todo.reject",
      targetType: "todo",
      targetId: row.id,
      changes: { status: [row.status, decision.status] },
      createdAt: new Date(),
    });
    return updated;
  }

  /** 业务模块先验证业务权限与范围；待办、编号与通知共用同一业务事务。 */
  async create(
    actor: IdentityContext,
    tx: TodoTransaction,
    input: {
      type: TodoType;
      title: string;
      assigneeOrgId: string;
      requiredPermission: string;
      refType: string;
      refId: string;
      payload?: Record<string, unknown>;
    },
  ) {
    const no = await this.numbers.next("todo", tx);
    return this.repository.create(tx, {
      no,
      type: input.type,
      title: input.title,
      assigneeOrgId: input.assigneeOrgId.toLowerCase(),
      requiredPermission: input.requiredPermission,
      refType: input.refType,
      refId: input.refId.toLowerCase(),
      payload: input.payload ?? {},
      createdBy: actor.identityId,
      updatedBy: actor.identityId,
    });
  }

  private async notifyInitiator(
    tx: TodoTransaction,
    row: TodoRow,
    status: "approved" | "rejected",
    comment: string | null,
  ) {
    if (!row.createdBy) return;
    const userId = await this.repository.ownerUserId(tx, row.createdBy);
    if (!userId) return;
    const verb = status === "approved" ? "已通过" : "已驳回";
    await this.notifications.emit(tx, null, {
      userId,
      identityId: row.createdBy,
      client: "admin",
      category: "todo",
      title: `待办${verb}：${row.title}`,
      content: comment ? `${verb}，处理意见：${comment}` : verb,
      link: null,
    });
  }

  private async snapshot(actor: IdentityContext) {
    if (!this.contexts)
      throw new ServiceUnavailableException("当前上下文不支持待办查询");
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
    if (!this.contexts || !(await this.contexts.isCurrent(revision)))
      throw new ServiceUnavailableException("身份权限正在变更，请重试");
  }
}
