import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  type AgentGrant,
  type AgentGrantList,
  type AgentGrantListQuery,
  type AgentGrantMutationResult,
  type AgentGrantOptions,
  type AgentGrantStatus,
  agentGrantListSchema,
  agentGrantMutationResultSchema,
  agentGrantOptionsSchema,
  agentGrantSchema,
  type CreateAgentGrant,
  type RevokeAgentGrant,
  type UpdateAgentGrant,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import {
  type AgentGrantRow,
  AgentGrantsRepository,
  type AgentGrantTransaction,
} from "./agent-grants.repository.js";

const revokeWindow = 200;
const CREATE = "school:agent-grant:create";

/**
 * 学校侧代理商授权：有效期必填且不晚于当前学年结束，权限只取可委派清单内的动作。
 * 撤销或到期后由 SchoolAccessGuard 直接查表判断，下一次请求即不可见。
 */
@Injectable()
export class AgentGrantsService {
  constructor(
    @Inject(AgentGrantsRepository)
    private readonly grants: AgentGrantsRepository,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
  ) {}

  async list(
    actor: IdentityContext,
    schoolId: string,
    query: AgentGrantListQuery,
  ): Promise<AgentGrantList> {
    await this.requireSchool(schoolId);
    const { items, total } = await this.grants.list({
      schoolId,
      ...(query.status ? { status: query.status } : {}),
      page: query.page,
      pageSize: query.pageSize,
    });
    const now = new Date();
    const canUpdate = actor.permissions.has("school:agent-grant:update");
    const canRevoke = actor.permissions.has("school:agent-grant:delete");
    return agentGrantListSchema.parse({
      items: items.map((item) =>
        toGrant(item.grant, item.agentName, now, { canUpdate, canRevoke }),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  /** 授权向导的候选代理商与到期日上限，取自真实组织与当前学年。 */
  async options(
    actor: IdentityContext,
    schoolId: string,
  ): Promise<AgentGrantOptions> {
    await this.requireSchool(schoolId);
    const [agents, yearEnd] = await Promise.all([
      this.grants.agents(),
      this.grants.currentYearEnd(),
    ]);
    return agentGrantOptionsSchema.parse({
      agents,
      validToMax: yearEnd ? yearEnd.toISOString() : null,
      canCreate: actor.permissions.has(CREATE),
    });
  }

  async create(
    actor: IdentityContext,
    schoolId: string,
    input: CreateAgentGrant,
  ): Promise<AgentGrantMutationResult> {
    await this.requireSchool(schoolId);
    const agent = await this.requireAgent(input.agentId);
    const validTo = await this.requireWithinYear(input.validTo);
    const validFrom = input.validFrom ? new Date(input.validFrom) : new Date();
    if (validFrom.getTime() >= validTo.getTime())
      throw new ApiException(90001, {
        fields: { validFrom: ["生效时间必须早于到期时间"] },
      });
    if (await this.grants.existing(agent.id, schoolId))
      throw new ApiException(90001, {
        fields: { agentId: ["该代理商已有未撤销的授权"] },
      });
    const result = await this.grants.transaction(async (tx) => {
      const row = await this.grants.create(tx, {
        id: v7(),
        agentId: agent.id,
        schoolId,
        permissions: input.permissions,
        validFrom,
        validTo,
        grantedBy: actor.identityId,
        createdBy: actor.identityId,
        updatedBy: actor.identityId,
      });
      if (!row) throw new ApiException(90001);
      await this.audit(tx, actor, schoolId, row, "school.agent_grant.create", {
        permissions: [null, row.permissions],
        validTo: [null, row.validTo],
      });
      return agentGrantMutationResultSchema.parse({
        id: row.id,
        version: row.version,
        status: statusOf(row, new Date()),
      });
    });
    // 授权变更属于范围缓存失效事件，推进版本让代理商的可见范围立即重算。
    await this.contexts.invalidate();
    return result;
  }

  async update(
    actor: IdentityContext,
    schoolId: string,
    id: string,
    input: UpdateAgentGrant,
  ): Promise<AgentGrantMutationResult> {
    await this.requireSchool(schoolId);
    const before = await this.requireGrant(schoolId, id);
    const validTo = await this.requireWithinYear(input.validTo);
    const validFrom = input.validFrom
      ? new Date(input.validFrom)
      : before.validFrom;
    if (validFrom.getTime() >= validTo.getTime())
      throw new ApiException(90001, {
        fields: { validFrom: ["生效时间必须早于到期时间"] },
      });
    const result = await this.grants.transaction(async (tx) => {
      const row = await this.grants.update(tx, {
        id,
        schoolId,
        version: input.version,
        permissions: input.permissions,
        validFrom,
        validTo,
        actorId: actor.identityId,
      });
      if (!row) throw new ApiException(90002);
      await this.audit(tx, actor, schoolId, row, "school.agent_grant.update", {
        permissions: [before.permissions, row.permissions],
        validTo: [before.validTo, row.validTo],
      });
      return agentGrantMutationResultSchema.parse({
        id: row.id,
        version: row.version,
        status: statusOf(row, new Date()),
      });
    });
    await this.contexts.invalidate();
    return result;
  }

  async revoke(
    actor: IdentityContext,
    schoolId: string,
    id: string,
    input: RevokeAgentGrant,
  ): Promise<AgentGrantMutationResult> {
    await this.requireSchool(schoolId);
    await this.requireGrant(schoolId, id);
    if (input.reason.length > revokeWindow)
      throw new ApiException(90001, {
        fields: { reason: ["原因过长"] },
      });
    const result = await this.grants.transaction(async (tx) => {
      const row = await this.grants.revoke(tx, {
        id,
        schoolId,
        version: input.version,
        reason: input.reason,
        actorId: actor.identityId,
      });
      if (!row) throw new ApiException(90002);
      await this.audit(tx, actor, schoolId, row, "school.agent_grant.revoke", {
        revokedAt: [null, row.revokedAt],
        revokeReason: [null, row.revokeReason],
      });
      return agentGrantMutationResultSchema.parse({
        id: row.id,
        version: row.version,
        status: "revoked",
      });
    });
    await this.contexts.invalidate();
    return result;
  }

  private async requireSchool(schoolId: string) {
    const school = await this.grants.organization(schoolId);
    if (!school || school.type !== "school" || school.status !== 1)
      throw new ApiException(90004);
    return school;
  }

  private async requireAgent(agentId: string) {
    const agent = await this.grants.organization(agentId);
    if (!agent || agent.type !== "agent" || agent.status !== 1)
      throw new ApiException(90001, {
        fields: { agentId: ["代理商不存在或已停用"] },
      });
    return agent;
  }

  private async requireGrant(schoolId: string, id: string) {
    const row = await this.grants.byId(schoolId, id);
    if (!row) throw new ApiException(90004);
    if (row.grant.revokedAt) throw new ApiException(90002);
    return row.grant;
  }

  /** 到期日必填且最晚到当前学年结束；没有当前学年时不接受授权。 */
  private async requireWithinYear(validTo: string) {
    const yearEnd = await this.grants.currentYearEnd();
    if (!yearEnd)
      throw new ApiException(90001, {
        fields: { validTo: ["请先设置当前学年"] },
      });
    const end = new Date(validTo);
    if (end.getTime() > yearEnd.getTime())
      throw new ApiException(90001, {
        fields: { validTo: ["到期日不能晚于当前学年结束"] },
      });
    return end;
  }

  private audit(
    tx: AgentGrantTransaction,
    actor: IdentityContext,
    schoolId: string,
    row: AgentGrantRow,
    action: string,
    changes: Record<string, unknown>,
  ) {
    return this.grants.audit(tx, {
      id: randomUUID(),
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: actor.orgId,
      schoolId,
      action,
      targetType: "agent_school_grant",
      targetId: row.id,
      changes: { agentId: row.agentId, ...changes },
      ip: "agent-grant",
      userAgent: "agent-grant",
      traceId: randomUUID(),
      createdAt: new Date(),
    });
  }
}

function statusOf(row: AgentGrantRow, now: Date): AgentGrantStatus {
  if (row.revokedAt) return "revoked";
  if (
    row.validTo.getTime() <= now.getTime() ||
    row.validFrom.getTime() > now.getTime()
  )
    return "expired";
  return "active";
}

function toGrant(
  row: AgentGrantRow,
  agentName: string,
  now: Date,
  actions: { canUpdate: boolean; canRevoke: boolean },
): AgentGrant {
  const status = statusOf(row, now);
  return agentGrantSchema.parse({
    id: row.id,
    schoolId: row.schoolId,
    agentId: row.agentId,
    agentName,
    permissions: row.permissions,
    validFrom: row.validFrom.toISOString(),
    validTo: row.validTo.toISOString(),
    status,
    revokeReason: row.revokeReason,
    version: row.version,
    // 已收回的授权不再可调整；动作按操作人真实权限返回，避免只读角色误触 403。
    allowedActions:
      status === "revoked"
        ? []
        : [
            ...(actions.canUpdate ? (["update"] as const) : []),
            ...(actions.canRevoke ? (["revoke"] as const) : []),
          ],
  });
}
