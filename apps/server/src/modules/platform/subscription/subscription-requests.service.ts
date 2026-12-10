import {
  Inject,
  Injectable,
  type OnModuleInit,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  appRegistry,
  type DeclaredPermissionCode,
  type SubscriptionRequestApp,
  type SubscriptionRequestApprove,
  type SubscriptionRequestCreate,
  type SubscriptionRequestOptions,
  type SubscriptionRequestQuery,
  type SubscriptionRequestReject,
  subscriptionRequestOptionsSchema,
  subscriptionRequestSchema,
  subscriptionRequestsSchema,
} from "@smart-sport/contracts";
import {
  shanghaiDate,
  shanghaiInstant,
  subscriptionStatus,
} from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import { NotificationsService } from "../../foundation/notifications/index.js";
import { NumbersService } from "../../foundation/numbers/index.js";
import { OutboxService } from "../../foundation/outbox/index.js";
import { TasksService } from "../../foundation/tasks/index.js";
import { TodosService } from "../../foundation/todos/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import { OnboardingRepository } from "../onboarding/onboarding.repository.js";
import { ParamsService } from "../params/index.js";
import { ScopeService } from "../scope/index.js";
import { SubscriptionRepository } from "./subscription.repository.js";
import { SubscriptionLifecycleService } from "./subscription-lifecycle.service.js";
import {
  type SubscriptionRequestRow,
  SubscriptionRequestsRepository,
  type SubscriptionRequestTransaction,
} from "./subscription-requests.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };
const VIEW = "platform:subscription:view";
const CREATE = "platform:subscription:create";
const APPROVE = "platform:subscription:approve";
const BASE_APPS = ["school", "org"] as const;

/**
 * 学校服务申请：销售提交开通/续约/变更应用，平台审核后立即生效。
 * 同一学校同时只允许一条待审申请，审核人与发起人不能是同一个人。
 */
@Injectable()
export class SubscriptionRequestsService implements OnModuleInit {
  constructor(
    @Inject(SubscriptionRequestsRepository)
    private readonly repository: SubscriptionRequestsRepository,
    @Inject(SubscriptionRepository)
    private readonly subscriptions: SubscriptionRepository,
    @Inject(SubscriptionLifecycleService)
    private readonly lifecycle: SubscriptionLifecycleService,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(TodosService) private readonly todos: TodosService,
    @Inject(NumbersService) private readonly numbers: NumbersService,
    @Inject(ParamsService) private readonly params: ParamsService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
    @Inject(OnboardingRepository)
    private readonly onboarding: OnboardingRepository,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(OutboxService) private readonly events: OutboxService,
  ) {}

  /** 待办中心处理服务申请时回到同一套业务动作，避免两处状态不一致。 */
  onModuleInit() {
    this.todos.registerHandler(
      "subscription_review",
      async (tx, todo, decision, actor) => {
        const row = await this.repository.findById(tx, todo.refId);
        if (!row || row.status !== "pending") return;
        if (row.requesterIdentityId === actor.identityId)
          throw new ApiException(13004);
        if (decision.status === "approved")
          await this.apply(tx, row, actor, decision.comment, null);
        else await this.applyRejection(tx, row, actor, decision.comment, null);
      },
    );
  }

  list(
    actor: IdentityContext,
    schoolId: string,
    query: SubscriptionRequestQuery,
  ) {
    schoolId = schoolId.toLowerCase();
    return this.stable(actor, async (fresh) => {
      this.platform(fresh, VIEW);
      await this.scopes.requireSchool(fresh.identityId, VIEW, schoolId);
      const school = await this.repository.school(schoolId);
      if (!school) throw new ApiException(90004);
      const { rows, total } = await this.repository.list(schoolId, query);
      const items = await Promise.all(
        rows.map((row) => this.toResponse(row, fresh, school.name)),
      );
      return subscriptionRequestsSchema.parse({
        items,
        total,
        page: query.page,
        pageSize: query.pageSize,
      });
    });
  }

  options(
    actor: IdentityContext,
    schoolId: string,
  ): Promise<SubscriptionRequestOptions> {
    schoolId = schoolId.toLowerCase();
    return this.stable(actor, async (fresh) => {
      this.platform(fresh, VIEW);
      await this.scopes.requireSchool(fresh.identityId, VIEW, schoolId);
      if (!(await this.repository.school(schoolId)))
        throw new ApiException(90004);
      const allowed = async (permission: DeclaredPermissionCode) => {
        if (!fresh.permissions.has(permission)) return false;
        try {
          await this.scopes.requireSchool(
            fresh.identityId,
            permission,
            schoolId,
          );
          return true;
        } catch (error) {
          if (error instanceof ApiException && error.code === 90004)
            return false;
          throw error;
        }
      };
      return subscriptionRequestOptionsSchema.parse({
        canCreate: await allowed(CREATE),
        canApprove: await allowed(APPROVE),
      });
    });
  }

  create(
    actor: IdentityContext,
    schoolId: string,
    input: SubscriptionRequestCreate,
    metadata: Metadata,
  ) {
    schoolId = schoolId.toLowerCase();
    return this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const fresh = await this.fresh(actor);
      this.platform(fresh, CREATE);
      await this.scopes.requireSchool(fresh.identityId, CREATE, schoolId);
      await this.repository.lockSchool(tx, schoolId);
      const school = await this.repository.school(schoolId, tx);
      if (!school) throw new ApiException(90004);
      const { subscription, apps } = await this.subscriptions.snapshot(
        schoolId,
        tx,
        true,
      );
      if (await this.repository.pending(tx, schoolId))
        throw new ApiException(90002);
      if (input.type === "open" && subscription) throw new ApiException(90002);
      if (input.type !== "open" && !subscription) throw new ApiException(90004);
      if (
        input.salesIdentityId &&
        !(await this.subscriptions.salesIdentity(input.salesIdentityId, tx))
      )
        throw new ApiException(90004);
      for (const [index, app] of input.apps.entries())
        if (!appRegistry[app.code].identityTypes.includes("school"))
          throw new ApiException(90001, {
            fields: { apps: [`第 ${index + 1} 个应用不适用于学校`] },
          });
      const graceDays =
        input.graceDays ??
        subscription?.graceDays ??
        (await this.params.get("subscription.grace_days", tx));
      const row = await this.repository.create(tx, {
        schoolId,
        no: await this.numbers.next("subscription_request", tx),
        type: input.type,
        status: "pending",
        contractNo: input.contractNo,
        serviceStart: shanghaiInstant(input.serviceStart),
        serviceEnd: shanghaiInstant(input.serviceEnd),
        graceDays,
        salesIdentityId: input.salesIdentityId,
        apps: this.normalizeApps(input, apps),
        requesterIdentityId: fresh.identityId,
        requesterOrgId: fresh.orgId,
        createdBy: fresh.userId,
        updatedBy: fresh.userId,
      });
      const todo = await this.todos.create(fresh, tx, {
        type: "subscription_review",
        title: `服务申请：${school.name}`,
        assigneeOrgId: fresh.orgId,
        requiredPermission: APPROVE,
        refType: "subscription_request",
        refId: row.id,
        payload: { schoolId, type: input.type, no: row.no },
      });
      const attached = await this.repository.attachTodo(
        tx,
        row,
        todo.id,
        fresh.userId,
      );
      await this.repository.audit(tx, {
        userId: fresh.userId,
        identityId: fresh.identityId,
        orgId: fresh.orgId,
        action: "subscription.request_create",
        targetType: "subscription_request",
        targetId: row.id,
        changes: {
          type: input.type,
          contractNo: input.contractNo,
          serviceStart: input.serviceStart,
          serviceEnd: input.serviceEnd,
          apps: row.apps.map((app) => app.code),
        },
        ...metadata,
        createdAt: new Date(),
      });
      return this.toResponse(attached ?? row, fresh, school.name);
    });
  }

  /**
   * 向导合同提交在调用方已授权事务内调用：不要求发起人具备订阅创建权限，
   * 但仍复用既有“无待审、无现有服务、销售有效、基础应用随服务期”校验。
   */
  async createOnboardingOpenRequest(
    tx: SubscriptionRequestTransaction,
    actor: IdentityContext,
    schoolId: string,
    input: {
      contractNo: string;
      serviceStart: string;
      serviceEnd: string;
      salesIdentityId: string | null;
    },
    onboardingDraftId: string,
    metadata: Metadata,
  ) {
    schoolId = schoolId.toLowerCase();
    await this.repository.lockSchool(tx, schoolId);
    const school = await this.repository.school(schoolId, tx);
    if (!school) throw new ApiException(90004);
    const { subscription, apps } = await this.subscriptions.snapshot(
      schoolId,
      tx,
      true,
    );
    if (subscription) throw new ApiException(90002);
    if (await this.repository.pending(tx, schoolId))
      throw new ApiException(90002);
    if (
      input.salesIdentityId &&
      !(await this.subscriptions.salesIdentity(input.salesIdentityId, tx))
    )
      throw new ApiException(90004);
    const graceDays = await this.params.get("subscription.grace_days", tx);
    const createInput: SubscriptionRequestCreate = {
      type: "open",
      contractNo: input.contractNo,
      serviceStart: input.serviceStart,
      serviceEnd: input.serviceEnd,
      salesIdentityId: input.salesIdentityId,
      apps: [],
    } as SubscriptionRequestCreate;
    const row = await this.repository.create(tx, {
      schoolId,
      no: await this.numbers.next("subscription_request", tx),
      type: "open",
      status: "pending",
      contractNo: input.contractNo,
      serviceStart: shanghaiInstant(input.serviceStart),
      serviceEnd: shanghaiInstant(input.serviceEnd),
      graceDays,
      salesIdentityId: input.salesIdentityId,
      apps: this.normalizeApps(createInput, apps),
      requesterIdentityId: actor.identityId,
      requesterOrgId: actor.orgId,
      onboardingDraftId: onboardingDraftId.toLowerCase(),
      createdBy: actor.userId,
      updatedBy: actor.userId,
    });
    const todo = await this.todos.create(actor, tx, {
      type: "subscription_review",
      title: `服务申请：${school.name}`,
      assigneeOrgId: actor.orgId,
      requiredPermission: APPROVE,
      refType: "subscription_request",
      refId: row.id,
      payload: { schoolId, type: "open", no: row.no },
    });
    const attached = await this.repository.attachTodo(
      tx,
      row,
      todo.id,
      actor.userId,
    );
    await this.repository.audit(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: actor.orgId,
      action: "subscription.request_create",
      targetType: "subscription_request",
      targetId: row.id,
      changes: {
        type: "open",
        contractNo: input.contractNo,
        serviceStart: input.serviceStart,
        serviceEnd: input.serviceEnd,
        onboardingDraftId: onboardingDraftId.toLowerCase(),
        apps: row.apps.map((app) => app.code),
      },
      ...metadata,
      createdAt: new Date(),
    });
    return attached ?? row;
  }

  approve(
    actor: IdentityContext,
    schoolId: string,
    id: string,
    input: SubscriptionRequestApprove,
    metadata: Metadata,
  ) {
    return this.decide(actor, schoolId, id, input, metadata, "approved");
  }

  reject(
    actor: IdentityContext,
    schoolId: string,
    id: string,
    input: SubscriptionRequestReject,
    metadata: Metadata,
  ) {
    return this.decide(actor, schoolId, id, input, metadata, "rejected");
  }

  private decide(
    actor: IdentityContext,
    schoolId: string,
    id: string,
    input: SubscriptionRequestApprove | SubscriptionRequestReject,
    metadata: Metadata,
    status: "approved" | "rejected",
  ) {
    schoolId = schoolId.toLowerCase();
    id = id.toLowerCase();
    return this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const fresh = await this.fresh(actor);
      this.platform(fresh, APPROVE);
      await this.scopes.requireSchool(fresh.identityId, APPROVE, schoolId);
      await this.repository.lockSchool(tx, schoolId);
      const row = await this.repository.findById(tx, id);
      if (!row || row.schoolId.toLowerCase() !== schoolId)
        throw new ApiException(90004);
      if (row.requesterIdentityId === fresh.identityId)
        throw new ApiException(13004);
      if (row.version !== input.version) throw new ApiException(90002);
      if (row.status !== "pending") throw new ApiException(20401);
      const school = await this.repository.school(schoolId, tx);
      if (!school) throw new ApiException(90004);
      const comment = input.comment ?? null;
      const updated =
        status === "approved"
          ? await this.apply(tx, row, fresh, comment, metadata)
          : await this.applyRejection(tx, row, fresh, comment, metadata);
      if (row.todoId)
        await this.todos.complete(tx, row.todoId, {
          status,
          comment,
          actor: fresh,
        });
      return this.toResponse(updated, fresh, school.name);
    });
  }

  private async apply(
    tx: SubscriptionRequestTransaction,
    row: SubscriptionRequestRow,
    actor: IdentityContext,
    comment: string | null,
    metadata: Metadata | null,
  ) {
    if (row.type === "open") {
      await this.lifecycle.initialize(
        tx,
        {
          schoolId: row.schoolId,
          salesIdentityId: row.salesIdentityId,
          serviceStart: shanghaiDate(row.serviceStart),
          serviceEnd: shanghaiDate(row.serviceEnd),
          contractNo: row.contractNo,
          graceDays: row.graceDays,
        },
        actor.identityId,
      );
      await this.transitionOnboardingApproved(tx, row, actor);
      for (const app of row.apps)
        if (!BASE_APPS.includes(app.code as (typeof BASE_APPS)[number]))
          await this.subscriptions.upsertApp(tx, {
            schoolId: row.schoolId,
            appCode: app.code,
            startDate: shanghaiInstant(app.startDate),
            endDate: shanghaiInstant(app.endDate),
            source: app.source,
            actorId: actor.userId,
          });
    } else {
      const { subscription } = await this.subscriptions.snapshot(
        row.schoolId,
        tx,
        true,
      );
      if (!subscription) throw new ApiException(90004);
      const next = await this.subscriptions.update(tx, subscription, {
        contractNo: row.contractNo,
        serviceStart: row.serviceStart,
        serviceEnd: row.serviceEnd,
        graceDays: row.graceDays,
        status: subscriptionStatus(row, shanghaiDate(new Date())),
        salesIdentityId: row.salesIdentityId,
        updatedBy: actor.userId,
      });
      if (!next) throw new ApiException(90002);
      for (const app of row.apps)
        await this.subscriptions.upsertApp(tx, {
          schoolId: row.schoolId,
          appCode: app.code,
          startDate: shanghaiInstant(app.startDate),
          endDate: shanghaiInstant(app.endDate),
          source: app.source,
          actorId: actor.userId,
        });
      if (row.type === "change")
        await this.subscriptions.softDeleteApps(
          tx,
          row.schoolId,
          row.apps.map((app) => app.code),
          actor.userId,
        );
      await this.lifecycle.recordChange(
        tx,
        next,
        subscription.status,
        actor.identityId,
      );
    }
    const decided = await this.repository.decide(tx, row, {
      status: "approved",
      decidedBy: actor.identityId,
      decidedAt: new Date(),
      comment,
    });
    if (!decided) throw new ApiException(90002);
    await this.auditDecision(
      tx,
      decided,
      actor,
      "subscription.request_approve",
      comment,
      metadata,
    );
    await this.notify(tx, row, "已通过", comment);
    return decided;
  }

  private async applyRejection(
    tx: SubscriptionRequestTransaction,
    row: SubscriptionRequestRow,
    actor: IdentityContext,
    comment: string | null,
    metadata: Metadata | null,
  ) {
    await this.transitionOnboardingRejected(tx, row, actor, comment);
    const decided = await this.repository.decide(tx, row, {
      status: "rejected",
      decidedBy: actor.identityId,
      decidedAt: new Date(),
      comment,
    });
    if (!decided) throw new ApiException(90002);
    await this.auditDecision(
      tx,
      decided,
      actor,
      "subscription.request_reject",
      comment,
      metadata,
    );
    await this.notify(tx, row, "已驳回", comment);
    return decided;
  }

  private async transitionOnboardingApproved(
    tx: SubscriptionRequestTransaction,
    row: SubscriptionRequestRow,
    actor: IdentityContext,
  ) {
    if (!row.onboardingDraftId) return;
    const draft = await this.onboarding.findByIdForReview(
      tx,
      row.onboardingDraftId,
      true,
    );
    if (!draft || draft.status !== "review" || draft.schoolId !== row.schoolId)
      return;
    const task = await this.tasks.create(
      actor,
      { type: "provision", schoolId: row.schoolId, summary: { total: 1 } },
      tx,
    );
    const eventId = await this.events.append(
      tx,
      {
        topic: "onboarding.provision.requested",
        schoolId: row.schoolId,
        payload: { recordId: draft.id, version: draft.version + 1 },
      },
      draft.createdBy,
    );
    await this.onboarding.saveForReview(
      tx,
      draft,
      {
        taskId: task.id,
        provisionEventId: eventId,
        status: "queued",
        step: 4,
        reviewError: null,
      },
      actor.identityId,
    );
  }

  private async transitionOnboardingRejected(
    tx: SubscriptionRequestTransaction,
    row: SubscriptionRequestRow,
    actor: IdentityContext,
    comment: string | null,
  ) {
    if (!row.onboardingDraftId) return;
    const draft = await this.onboarding.findByIdForReview(
      tx,
      row.onboardingDraftId,
      true,
    );
    if (!draft || draft.status !== "review" || draft.schoolId !== row.schoolId)
      return;
    await this.onboarding.saveForReview(
      tx,
      draft,
      { status: "draft", step: 3, reviewError: comment },
      actor.identityId,
    );
  }

  private auditDecision(
    tx: SubscriptionRequestTransaction,
    row: SubscriptionRequestRow,
    actor: IdentityContext,
    action: string,
    comment: string | null,
    metadata: Metadata | null,
  ) {
    return this.repository.audit(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: actor.orgId,
      action,
      targetType: "subscription_request",
      targetId: row.id,
      changes: { status: ["pending", row.status], comment },
      ...(metadata ?? {}),
      createdAt: new Date(),
    });
  }

  private async notify(
    tx: SubscriptionRequestTransaction,
    row: SubscriptionRequestRow,
    verb: string,
    comment: string | null,
  ) {
    const userId = await this.repository.ownerUserId(
      tx,
      row.requesterIdentityId,
    );
    if (!userId) return;
    await this.notifications.emit(tx, null, {
      userId,
      identityId: row.requesterIdentityId,
      client: "admin",
      category: "subscription",
      title: `服务申请${verb}：${row.no}`,
      content: comment ? `${verb}，处理意见：${comment}` : verb,
      link: null,
    });
  }

  /** 基础应用始终随服务期，额外应用由申请显式给出，续约未给出时沿用现值。 */
  private normalizeApps(
    input: SubscriptionRequestCreate,
    current: {
      appCode: string;
      startDate: Date;
      endDate: Date;
      source: "contract" | "trial" | "gift";
    }[],
  ): SubscriptionRequestApp[] {
    const source = input.contractNo
      ? ("contract" as const)
      : ("trial" as const);
    const apps = new Map<string, SubscriptionRequestApp>();
    for (const code of BASE_APPS)
      apps.set(code, {
        code,
        startDate: input.serviceStart,
        endDate: input.serviceEnd,
        source,
      });
    for (const app of input.apps) apps.set(app.code, app);
    if (input.type === "renew" && input.apps.length === 0)
      for (const app of current)
        if (!apps.has(app.appCode))
          apps.set(app.appCode, {
            code: app.appCode as SubscriptionRequestApp["code"],
            startDate: shanghaiDate(app.startDate),
            endDate: shanghaiDate(app.endDate),
            source: app.source,
          });
    return [...apps.values()];
  }

  private async toResponse(
    row: SubscriptionRequestRow,
    actor: IdentityContext,
    schoolName: string,
  ) {
    const [requesterName, salesName] = await Promise.all([
      this.repository.identityName(row.requesterIdentityId),
      row.salesIdentityId
        ? this.repository.identityName(row.salesIdentityId)
        : Promise.resolve(null),
    ]);
    return subscriptionRequestSchema.parse({
      id: row.id,
      no: row.no,
      schoolId: row.schoolId,
      schoolName,
      type: row.type,
      status: row.status,
      contractNo: row.contractNo,
      serviceStart: shanghaiDate(row.serviceStart),
      serviceEnd: shanghaiDate(row.serviceEnd),
      graceDays: row.graceDays,
      salesIdentityId: row.salesIdentityId,
      salesName: salesName ?? null,
      apps: row.apps.map((app) => ({
        ...app,
        name: appRegistry[app.code].name,
      })),
      requesterIdentityId: row.requesterIdentityId,
      requesterName: requesterName ?? null,
      decidedBy: row.decidedBy,
      decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
      comment: row.comment,
      createdAt: row.createdAt.toISOString(),
      version: row.version,
      allowedActions:
        row.status === "pending" &&
        actor.permissions.has(APPROVE) &&
        actor.identityId !== row.requesterIdentityId
          ? (["approve", "reject"] as const)
          : [],
    });
  }

  private platform(actor: IdentityContext, permission: DeclaredPermissionCode) {
    if (actor.identityType !== "company" || !actor.permissions.has(permission))
      throw new ApiException(11101);
  }

  private async fresh(actor: IdentityContext) {
    const { context } = await this.contexts.loadSnapshot(
      actor.identityId,
      actor.client,
    );
    if (
      context.userId !== actor.userId ||
      context.tokenVersion !== actor.tokenVersion
    )
      throw new ApiException(10005);
    return context;
  }

  private async stable<T>(
    actor: IdentityContext,
    read: (fresh: IdentityContext) => Promise<T>,
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      try {
        const result = await read(context);
        if (await this.contexts.isCurrent(revision)) return result;
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("学校服务正在变更，请重试");
  }
}
