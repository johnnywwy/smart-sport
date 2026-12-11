import { Inject, Injectable } from "@nestjs/common";
import type {
  DeclaredPermissionCode,
  OnboardingListQuery,
  OnboardingStep,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import type { IdentityContext } from "../identity-context/index.js";
import { MemberPolicy } from "../members/index.js";
import { onboardingResponse } from "./onboarding.mapper.js";
import {
  OnboardingRepository,
  type OnboardingRow,
  type OnboardingTransaction,
} from "./onboarding.repository.js";
@Injectable()
export class OnboardingService {
  constructor(
    @Inject(OnboardingRepository)
    private readonly repository: OnboardingRepository,
    @Inject(MemberPolicy) private readonly policy: MemberPolicy,
  ) {}
  /** 开通草稿仅本人公司身份可读写，学校尚未创建时不借用全量学校范围。 */
  async authorize(
    tx: OnboardingTransaction,
    actor: IdentityContext,
    permission: DeclaredPermissionCode,
  ) {
    await this.repository.lockPolicy(tx);
    const fresh = await this.policy.actor(tx, actor, permission);
    if (fresh.identityType !== "company" || fresh.orgType !== "company")
      throw new ApiException(11101);
    return fresh;
  }
  /** 页面入口能力在同一权限屏障内计算，负责身份仅列本公司启用成员。 */
  options(actor: IdentityContext) {
    return this.repository.transaction(async (tx) => {
      actor = await this.authorize(tx, actor, "platform:onboarding:view");
      return {
        allowedActions: (["create", "update"] as const).filter((action) =>
          actor.permissions.has(`platform:onboarding:${action}`),
        ),
        sales: actor.permissions.has("platform:onboarding:update")
          ? await this.repository.salesOptions(tx, actor.orgId)
          : [],
      };
    });
  }
  create(actor: IdentityContext, traceId: string) {
    return this.repository.transaction(async (tx) => {
      actor = await this.authorize(tx, actor, "platform:onboarding:create");
      const row = await this.repository.create(tx, {
        id: v7(),
        orgId: actor.orgId,
        createdBy: actor.identityId,
        updatedBy: actor.identityId,
      });
      if (!row) throw new Error("草稿创建未返回记录");
      await this.audit(
        tx,
        actor,
        row.id,
        "onboarding.draft.create",
        traceId,
        {},
      );
      return this.response(tx, actor, row);
    });
  }
  list(actor: IdentityContext, query: OnboardingListQuery) {
    return this.repository.transaction(async (tx) => {
      actor = await this.authorize(tx, actor, "platform:onboarding:view");
      const result = await this.repository.list(tx, actor, query);
      return {
        ...result,
        items: await Promise.all(
          result.items.map((row) => this.response(tx, actor, row)),
        ),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }
  detail(actor: IdentityContext, id: string) {
    return this.repository.transaction(async (tx) => {
      actor = await this.authorize(tx, actor, "platform:onboarding:view");
      const row = await this.repository.find(tx, actor, id.toLowerCase());
      if (!row) throw new ApiException(90004);
      return this.response(tx, actor, row);
    });
  }
  save(
    actor: IdentityContext,
    id: string,
    input: OnboardingStep,
    traceId: string,
  ) {
    return this.repository.transaction(async (tx) => {
      actor = await this.authorize(tx, actor, "platform:onboarding:update");
      const row = await this.repository.find(tx, actor, id.toLowerCase(), true);
      if (!row) throw new ApiException(90004);
      if (row.version !== input.version) throw new ApiException(90002);
      if (row.status !== "draft")
        throw new ApiException(90001, {
          fields: { _request: ["已提交的开通资料不能修改"] },
        });
      if (
        (input.step === 2 && !row.school) ||
        (input.step === 3 && (!row.school || !row.profile))
      )
        throw new ApiException(90001, {
          fields: { step: ["请先完成前面的步骤"] },
        });
      if (input.step === 1) {
        if (!(await this.repository.region(tx, input.data.regionCode)))
          throw new ApiException(90001, {
            fields: { regionCode: ["区划不存在或已停用"] },
          });
        if (
          await this.repository.duplicateCode(
            tx,
            input.data.schoolCode,
            row.schoolId,
          )
        )
          throw new ApiException(12005);
      }
      if (
        input.step === 3 &&
        input.data.salesIdentityId &&
        !(await this.repository.sales(
          tx,
          input.data.salesIdentityId,
          actor.orgId,
        ))
      )
        throw new ApiException(90004);
      const changes =
        input.step === 1
          ? { school: input.data }
          : input.step === 2
            ? { profile: input.data }
            : { service: input.data };
      const saved = await this.repository.save(
        tx,
        row,
        { ...changes, step: Math.max(row.step, Math.min(3, input.step + 1)) },
        actor.identityId,
      );
      if (!saved) throw new ApiException(90002);
      await this.audit(tx, actor, row.id, "onboarding.draft.save", traceId, {
        step: input.step,
        version: saved.version,
      });
      return this.response(tx, actor, saved);
    });
  }
  async response(
    tx: OnboardingTransaction,
    actor: IdentityContext,
    row: OnboardingRow,
  ) {
    return onboardingResponse(
      row,
      actor.permissions,
      await this.repository.task(tx, row.taskId),
    );
  }
  /** 幂等结果重放前仍校验当前身份、资源归属和组织启用状态。 */
  assertOwned(
    actor: IdentityContext,
    id: string,
    permission: DeclaredPermissionCode,
  ) {
    return this.repository.transaction(async (tx) => {
      actor = await this.authorize(tx, actor, permission);
      const row = await this.repository.find(tx, actor, id.toLowerCase());
      if (
        !row ||
        (row.schoolId &&
          !(await this.repository.activeSchool(tx, row.schoolId)))
      )
        throw new ApiException(90004);
    });
  }
  private audit(
    tx: OnboardingTransaction,
    actor: IdentityContext,
    id: string,
    action: string,
    traceId: string,
    changes: Record<string, unknown>,
  ) {
    return this.repository.audit(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: actor.orgId,
      targetType: "onboarding",
      targetId: id,
      action,
      traceId,
      changes,
      createdAt: new Date(),
    });
  }
}
