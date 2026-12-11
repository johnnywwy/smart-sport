import { Inject, Injectable } from "@nestjs/common";
import {
  appDefinitions,
  type FeatureToggleSet,
  featureToggleListSchema,
  featureToggleSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import type { SchoolTransaction } from "../../../infra/tenant/school-write.repository.js";
import { featureToggles } from "../../../schema/public.js";
import type { IdentityContext } from "../identity-context/index.js";
import { FeatureTogglesRepository } from "./feature-toggles.repository.js";

const VIEW = "system:feature-toggle:view";
const UPDATE = "system:feature-toggle:update";
type Metadata = { traceId: string; ip: string; userAgent: string };

/**
 * 功能开关管理：仅公司身份（system:feature-toggle）。全局关停影响所有组织；
 * 学校/组织级只影响 targetId 对应组织，解析时最具体层级优先。
 * 不能关停开关管理本身（system:feature-toggle），避免把自己锁在外面。
 */
@Injectable()
export class FeatureTogglesService {
  constructor(
    @Inject(FeatureTogglesRepository)
    private readonly repository: FeatureTogglesRepository,
  ) {}

  private platform(actor: IdentityContext, permission: string) {
    if (actor.identityType !== "company" || !actor.permissions.has(permission))
      throw new ApiException(11101);
  }

  list(actor: IdentityContext) {
    this.platform(actor, VIEW);
    return this.repository.list().then((rows) =>
      featureToggleListSchema.parse({
        items: rows.map((r) => ({
          id: r.id,
          scope: r.scope,
          targetId: r.targetId ?? null,
          appCode: r.appCode,
          featureCode: r.featureCode,
          enabled: r.enabled,
          version: r.version,
          updatedAt: r.updatedAt.toISOString(),
          allowedActions: ["update", "delete"] as const,
        })),
      }),
    );
  }

  async set(
    actor: IdentityContext,
    input: FeatureToggleSet,
    metadata: Metadata,
  ) {
    this.platform(actor, UPDATE);
    if (input.appCode === "system" && input.featureCode === "feature-toggle")
      throw new ApiException(90001, {
        fields: { featureCode: ["功能开关管理本身不能关闭"] },
      });
    const app = appDefinitions.find((a) => a.code === input.appCode);
    if (!app || !(input.featureCode in app.features))
      throw new ApiException(90001, {
        fields: { featureCode: ["功能不存在"] },
      });
    const targetId =
      input.scope === "global" ? null : (input.targetId?.toLowerCase() ?? null);
    if (input.scope !== "global" && !targetId)
      throw new ApiException(90001, {
        fields: { targetId: ["学校/组织作用域必须指定目标组织"] },
      });
    if (targetId && !(await this.repository.orgExists(targetId)))
      throw new ApiException(90004);
    return this.repository.transaction(async (tx) => {
      const existing = await this.repository.byScope(
        input.scope,
        targetId,
        input.appCode,
        input.featureCode,
      );
      if (!existing) {
        if (input.version !== undefined) throw new ApiException(90002);
        const inserted = (
          await tx
            .insert(featureToggles)
            .values({
              id: v7(),
              scope: input.scope,
              targetId,
              appCode: input.appCode,
              featureCode: input.featureCode,
              enabled: input.enabled,
              createdBy: actor.identityId,
              updatedBy: actor.identityId,
            })
            .returning()
        )[0];
        if (!inserted) throw new ApiException(90500);
        await this.audit(
          tx,
          actor,
          inserted.id,
          "feature-toggle.set",
          {
            scope: input.scope,
            targetId,
            appCode: input.appCode,
            featureCode: input.featureCode,
            enabled: input.enabled,
          },
          metadata,
        );
        return this.toResponse(inserted);
      }
      if (input.version !== undefined && input.version !== existing.version)
        throw new ApiException(90002);
      const updated = await this.repository.update(
        tx,
        existing.id,
        existing.version,
        actor.identityId,
        { enabled: input.enabled },
      );
      await this.audit(
        tx,
        actor,
        updated.id,
        "feature-toggle.set",
        {
          enabled: [existing.enabled, updated.enabled],
        },
        metadata,
      );
      return this.toResponse(updated);
    });
  }

  async remove(
    actor: IdentityContext,
    id: string,
    input: { version: number },
    metadata: Metadata,
  ) {
    this.platform(actor, UPDATE);
    return this.repository.transaction(async (tx) => {
      const rows = await this.repository.list();
      const existing = rows.find((r) => r.id === id.toLowerCase());
      if (!existing) throw new ApiException(90004);
      if (existing.version !== input.version) throw new ApiException(90002);
      const deleted = await this.repository.softDelete(
        tx,
        existing.id,
        existing.version,
        actor.identityId,
      );
      await this.audit(
        tx,
        actor,
        deleted.id,
        "feature-toggle.delete",
        {
          scope: existing.scope,
          appCode: existing.appCode,
          featureCode: existing.featureCode,
        },
        metadata,
      );
      return this.toResponse(deleted);
    });
  }

  private toResponse(row: {
    id: string;
    scope: "global" | "school" | "org";
    targetId: string | null;
    appCode: string;
    featureCode: string;
    enabled: boolean;
    version: number;
    updatedAt: Date;
  }) {
    return featureToggleSchema.parse({
      id: row.id,
      scope: row.scope,
      targetId: row.targetId ?? null,
      appCode: row.appCode,
      featureCode: row.featureCode,
      enabled: row.enabled,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
      allowedActions: ["update", "delete"] as const,
    });
  }

  private async audit(
    tx: SchoolTransaction,
    actor: IdentityContext,
    targetId: string,
    action: string,
    changes: Record<string, unknown>,
    metadata: Metadata,
  ) {
    await auditWriter.write(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: actor.orgId,
      schoolId: null,
      action,
      targetType: "feature_toggle",
      targetId,
      changes,
      ...metadata,
      createdAt: new Date(),
    });
  }
}
