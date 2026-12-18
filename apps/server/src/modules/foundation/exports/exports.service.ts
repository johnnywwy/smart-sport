import { Inject, Injectable } from "@nestjs/common";
import {
  type ExportOptions,
  type ExportRequest,
  type ExportResult,
  exportOptionsSchema,
  exportResultSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { SubscriptionStateService } from "../../platform/subscription/index.js";
import { RopePkService } from "../../school/rope/index.js";
import { OutboxService } from "../outbox/index.js";
import { TasksService } from "../tasks/index.js";
import {
  type ExportFeatureCode,
  exportFeatureDefinitions,
} from "./export-features.js";
import { ExportsRepository } from "./exports.repository.js";

@Injectable()
export class ExportsService {
  constructor(
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(SubscriptionStateService)
    private readonly subscriptions: SubscriptionStateService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(ExportsRepository) private readonly repository: ExportsRepository,
    @Inject(RopePkService) private readonly ropePk: RopePkService,
  ) {}

  /**
   * 平台级导出登记：与单校导出共用同一套任务与事件登记，只是学校归属为空，
   * 且不做学校服务状态校验——平台总览没有单校服务期概念，范围由调用方
   * 按导出人当前的 view 权限在 worker 取数时重新计算。
   * 调用方必须已核对公司身份与 view/export 双权限，这里再次拒绝缺失动作。
   */
  async createPlatform(
    actor: IdentityContext,
    input: Extract<ExportRequest, { feature: "agent-grant-overview" }>,
  ): Promise<ExportResult> {
    if (
      actor.identityType !== "company" ||
      !actor.permissions.has("platform:grant:view") ||
      !actor.permissions.has("platform:grant:export")
    )
      throw new ApiException(11101);
    return this.repository.transaction(async (tx) => {
      const task = await this.tasks.create(
        actor,
        { type: "export", schoolId: null },
        tx,
      );
      const request = await this.repository.createRequest(tx, {
        id: v7(),
        taskId: task.id,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId: null,
        feature: "agent-grant-overview",
        includeSensitive: false,
        payload: input as unknown as Record<string, unknown>,
        status: "queued",
        rowCount: 0,
        createdBy: actor.identityId,
        updatedBy: actor.identityId,
      });
      await this.outbox.append(
        tx,
        {
          topic: "export.create.requested",
          schoolId: null,
          payload: { recordId: request.id, version: request.version },
        },
        actor.identityId,
      );
      return exportResultSchema.parse({ task });
    });
  }

  /** 列表页据此显示导出入口；两个能力彼此独立，都只返回布尔值。 */
  options(actor: IdentityContext, feature: ExportFeatureCode): ExportOptions {
    const definition = exportFeatureDefinitions[feature];
    return exportOptionsSchema.parse({
      canExport: actor.permissions.has(definition.permission),
      canViewSensitive:
        definition.sensitivePermission !== null &&
        actor.permissions.has(definition.sensitivePermission),
    });
  }

  /**
   * 导出请求线程只做权限、服务状态与参数校验，然后登记任务、导出请求与
   * outbox 事件；取数与生成由 worker 消费完成。
   */
  async create(
    actor: IdentityContext,
    schoolId: string,
    input: ExportRequest,
  ): Promise<ExportResult> {
    const definition = exportFeatureDefinitions[input.feature];
    if (!actor.permissions.has(definition.permission))
      throw new ApiException(11101);
    const includeSensitive =
      "includeSensitive" in input && input.includeSensitive === true;
    if (
      includeSensitive &&
      (definition.sensitivePermission === null ||
        !actor.permissions.has(definition.sensitivePermission))
    )
      throw new ApiException(11101);
    await this.subscriptions.requireOperation(
      schoolId,
      "school",
      "export",
      actor,
    );
    if (input.feature === "rope-pk-report")
      await this.ropePk.authorizeReport(input.query.roomId, schoolId, actor);
    return this.repository.transaction(async (tx) => {
      const task = await this.tasks.create(
        actor,
        { type: "export", schoolId },
        tx,
      );
      const request = await this.repository.createRequest(tx, {
        id: v7(),
        taskId: task.id,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId: schoolId.toLowerCase(),
        feature: input.feature,
        includeSensitive,
        payload: input as unknown as Record<string, unknown>,
        status: "queued",
        rowCount: 0,
        createdBy: actor.identityId,
        updatedBy: actor.identityId,
      });
      await this.outbox.append(
        tx,
        {
          topic: "export.create.requested",
          schoolId: schoolId.toLowerCase(),
          payload: { recordId: request.id, version: request.version },
        },
        actor.identityId,
      );
      return exportResultSchema.parse({ task });
    });
  }
}
