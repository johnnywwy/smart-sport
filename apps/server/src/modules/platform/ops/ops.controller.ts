import type { IncomingMessage } from "node:http";
import {
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
} from "@nestjs/common";
import {
  type OpsRetryBody,
  opsFailedTasksSchema,
  opsOverviewQuerySchema,
  opsOverviewSchema,
  opsQueueFailureParamsSchema,
  opsQueueFailuresSchema,
  opsQueueRetryResultSchema,
  opsRetryBodySchema,
  opsTenantMigrationsSchema,
  opsTenantRetryResultSchema,
  successResponseSchema,
  tenantParamsSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../identity-context/index.js";
import { OpsService } from "./ops.service.js";

/**
 * 平台运维面板挂在系统管理下：只允许公司身份按 system:ops 查看，
 * 重试动作另需 system:ops:update；不涉及单校范围与学校服务状态。
 */
@Controller("api/v1/ops")
export class OpsController {
  constructor(
    @Inject(OpsService) private readonly service: OpsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }

  private metadata(request: IncomingMessage) {
    return {
      traceId: this.cls.getId(),
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
    };
  }

  @Get("overview")
  @RequirePermissions("system:ops:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(opsOverviewSchema), "运维概览计数")
  overview() {
    return this.service.overview(this.actor());
  }

  @Get("queue-failures")
  @RequirePermissions("system:ops:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(opsQueueFailuresSchema),
    "队列死信列表",
  )
  queueFailures() {
    return this.service.queueFailures(this.actor());
  }

  @Post("queue-failures/:datasource/:id/retry")
  @RequirePermissions("system:ops:update")
  @HttpCode(200)
  @Idempotent("platform.ops.queue.retry", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { datasource: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.datasource.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(opsQueueRetryResultSchema),
    "重置队列死信重新投递",
  )
  retryQueueFailure(
    @Req() request: IncomingMessage,
    @ZodRequest("params", opsQueueFailureParamsSchema) params: {
      datasource: string;
      id: string;
    },
  ) {
    return this.service.retryQueueFailure(
      this.actor(),
      params.datasource,
      params.id,
      this.metadata(request),
    );
  }

  @Get("tenant-migrations")
  @RequirePermissions("system:ops:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(opsTenantMigrationsSchema),
    "学校库迁移状态",
  )
  tenantMigrations() {
    return this.service.tenantMigrations(this.actor());
  }

  @Post("tenant-migrations/:schoolId/retry")
  @RequirePermissions("system:ops:update")
  @HttpCode(200)
  @Idempotent("platform.ops.tenant.retry", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(opsTenantRetryResultSchema),
    "重试学校库迁移",
  )
  retryTenant(
    @Req() request: IncomingMessage,
    @ZodRequest("params", tenantParamsSchema) params: { schoolId: string },
    @ZodRequest("body", opsRetryBodySchema) input: OpsRetryBody,
  ) {
    return this.service.retryTenantMigration(
      this.actor(),
      params.schoolId,
      input.version,
      this.metadata(request),
    );
  }

  @Get("failed-tasks")
  @RequirePermissions("system:ops:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(opsFailedTasksSchema),
    "失败任务列表",
  )
  failedTasks() {
    return this.service.failedTasks(this.actor());
  }
}
