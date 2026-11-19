import { Inject, Injectable } from "@nestjs/common";
import type { OnboardingAdministrator } from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import { SchoolAdministratorService } from "../members/index.js";
import { SubscriptionStateService } from "../subscription/index.js";
import { OnboardingRepository } from "./onboarding.repository.js";
import { OnboardingService } from "./onboarding.service.js";

@Injectable()
export class OnboardingAdministratorService {
  constructor(
    @Inject(OnboardingRepository)
    private readonly repository: OnboardingRepository,
    @Inject(OnboardingService) private readonly drafts: OnboardingService,
    @Inject(SchoolAdministratorService)
    private readonly administrators: SchoolAdministratorService,
    @Inject(SubscriptionStateService)
    private readonly subscriptions: SubscriptionStateService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
  ) {}
  /** 第⑤步与账号、身份及审计原子保存；凭据只通过本次创建结果返回。 */
  async create(
    actor: IdentityContext,
    id: string,
    input: OnboardingAdministrator,
    traceId: string,
  ) {
    const result = await this.repository.transaction(async (tx) => {
      await this.administrators.lock(tx);
      actor = await this.drafts.authorize(
        tx,
        actor,
        "platform:onboarding:create",
      );
      const row = await this.repository.find(tx, actor, id.toLowerCase(), true);
      if (!row) throw new ApiException(90004);
      if (row.version !== input.version) throw new ApiException(90002);
      if (row.status !== "administrator" || row.administratorIdentityId)
        throw new ApiException(90001, {
          fields: { step: ["请先完成学校库开通，管理员不能重复创建"] },
        });
      if (
        !row.schoolId ||
        !(await this.repository.activeSchool(tx, row.schoolId)) ||
        !(await this.repository.activeTenant(tx, row.schoolId))
      )
        throw new ApiException(90004);
      await this.subscriptions.requireAccess(
        row.schoolId,
        "org:member:create",
        actor,
        tx,
      );
      const { identityId, ...account } = await this.administrators.initialize(
        tx,
        row.schoolId,
        input.data,
        actor,
        traceId,
      );
      const saved = await this.repository.save(
        tx,
        row,
        { administratorIdentityId: identityId, status: "import", step: 6 },
        actor.identityId,
      );
      await this.repository.audit(tx, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId: row.schoolId,
        action: "onboarding.administrator.create",
        targetType: "onboarding",
        targetId: row.id,
        traceId,
        changes: {
          administratorIdentityId: identityId,
          accountCreated: account.accountCreated,
          version: saved.version,
        },
        createdAt: new Date(),
      });
      return {
        draft: await this.drafts.response(tx, actor, saved),
        ...account,
      };
    });
    await this.contexts.invalidate();
    return result;
  }
}
