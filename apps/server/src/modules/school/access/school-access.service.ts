import {
  Inject,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  appDefinitions,
  type DeclaredPermissionCode,
  idSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import type {
  SchoolAccessActor,
  SchoolAccessRule,
} from "../../../core/school-access.guard.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ScopeService } from "../../platform/scope/index.js";
import { SubscriptionStateService } from "../../platform/subscription/index.js";
import { AgentGrantsRepository } from "../agent-grants/index.js";

const schoolViews = appDefinitions
  .filter((app) => app.code === "school")
  .flatMap((app) =>
    Object.keys(app.features).map(
      (feature) => `school:${feature}:view` as DeclaredPermissionCode,
    ),
  );

@Injectable()
export class SchoolAccessService {
  constructor(
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(SubscriptionStateService)
    private readonly subscriptions: SubscriptionStateService,
    @Inject(AgentGrantsRepository)
    private readonly grants: AgentGrantsRepository,
  ) {}

  /** 按路由声明的每个动作验证同一学校，不把查看范围与修改权限组合。 */
  async authorize(
    actor: SchoolAccessActor,
    schoolId: unknown,
    rule: SchoolAccessRule,
  ) {
    const parsed = idSchema.safeParse(schoolId);
    if (!parsed.success) throw new ApiException(90004);
    const id = parsed.data.toLowerCase();
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context: fresh, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      if (
        fresh.userId !== actor.userId ||
        fresh.tokenVersion !== actor.tokenVersion
      )
        throw new ApiException(10005);
      try {
        await this.check(fresh, id, rule);
        if (await this.contexts.isCurrent(revision)) return fresh;
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("学校访问权限正在变更，请重试");
  }
  private async check(
    actor: IdentityContext,
    schoolId: string,
    rule: SchoolAccessRule,
  ) {
    if (rule.kind === "own-file") {
      if (actor.orgType !== "school" || actor.orgId !== schoolId)
        throw new ApiException(90004);
      await this.subscriptions.requireOperation(
        schoolId,
        "school",
        ["GET", "HEAD"].includes(rule.method) ? "export" : "import",
        actor,
      );
      return;
    }
    if (rule.kind === "apps") {
      if (actor.orgType === "school" && actor.orgId === schoolId) return;
      await this.any(actor, schoolId, schoolViews, false);
      return;
    }
    if (!rule.required.length && !rule.alternatives.length)
      throw new InternalServerErrorException("学校业务路由未声明权限");
    for (const permission of rule.required)
      await this.permission(actor, schoolId, permission);
    for (const alternatives of rule.alternatives)
      await this.any(actor, schoolId, alternatives, true);
  }
  private async boundary(
    actor: IdentityContext,
    schoolId: string,
    permission: DeclaredPermissionCode,
  ) {
    if (
      actor.orgType === "school" &&
      ["school", "teacher", "student", "parent"].includes(actor.identityType) &&
      actor.orgId === schoolId
    )
      return;
    // 代理商只能进入被授权且授权仍有效的学校，且动作不能超出授权上限。
    if (actor.identityType === "agent") {
      const grant = await this.grants.active(actor.orgId, schoolId);
      if (!grant) throw new ApiException(90004);
      if (!grant.permissions.includes(permission))
        throw new ApiException(11101);
      return;
    }
    if (!["company", "bureau"].includes(actor.identityType))
      throw new ApiException(90004);
    await this.scopes.requireSchool(actor.identityId, permission, schoolId);
  }
  private async permission(
    actor: IdentityContext,
    schoolId: string,
    permission: DeclaredPermissionCode,
    service = true,
  ) {
    if (!actor.permissions.has(permission)) throw new ApiException(11101);
    await this.boundary(actor, schoolId, permission);
    if (service)
      await this.subscriptions.requireAccess(schoolId, permission, actor);
  }
  private async any(
    actor: IdentityContext,
    schoolId: string,
    group: DeclaredPermissionCode[],
    service: boolean,
  ) {
    const candidates = group.filter((permission) =>
      actor.permissions.has(permission),
    );
    if (!candidates.length) throw new ApiException(service ? 11101 : 90004);
    let serviceError: ApiException | undefined;
    for (const permission of candidates) {
      try {
        await this.permission(actor, schoolId, permission, service);
        return;
      } catch (error) {
        if (!(error instanceof ApiException)) throw error;
        if ([13001, 13002, 13003].includes(error.code)) serviceError = error;
        else if (error.code !== 90004) throw error;
      }
    }
    throw serviceError ?? new ApiException(90004);
  }
}
