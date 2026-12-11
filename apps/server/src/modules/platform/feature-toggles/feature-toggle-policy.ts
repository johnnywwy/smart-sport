import { Inject, Injectable } from "@nestjs/common";
import type { DeclaredPermissionCode } from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { FeatureTogglesRepository } from "./feature-toggles.repository.js";

export type FeatureToggleActor = {
  orgId: string;
  orgType: string;
  identityType: string;
};

/**
 * 功能开关守卫策略：路由权限通过后按 app:feature 查最具体层级开关，
 * 关闭时抛 13007。开关管理自身（system:feature-toggle）豁免，避免锁死。
 * 无开关行默认开启；学校级路由另按 schoolId 作用域解析（跨校查看时以目标校为准）。
 */
@Injectable()
export class FeatureTogglePolicy {
  constructor(
    @Inject(FeatureTogglesRepository)
    private readonly repository: FeatureTogglesRepository,
  ) {}

  async assertEnabled(
    actor: FeatureToggleActor,
    permissions: DeclaredPermissionCode[],
    schoolId?: string,
  ) {
    for (const permission of permissions) {
      const [appCode, featureCode] = permission.split(":");
      if (!appCode || !featureCode) continue;
      if (appCode === "system" && featureCode === "feature-toggle") continue;
      const effective = await this.repository.effective(
        appCode,
        featureCode,
        actor.orgId,
        schoolId?.toLowerCase() ?? null,
      );
      if (effective && !effective.enabled) throw new ApiException(13007);
    }
  }
}
