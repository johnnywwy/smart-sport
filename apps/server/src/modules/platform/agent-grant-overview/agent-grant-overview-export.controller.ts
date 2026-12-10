import { Controller, Header, Inject, Post } from "@nestjs/common";
import {
  type ExportRequest,
  type ExportResult,
  exportRequestSchema,
  exportResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { ApiException } from "../../../api-response.js";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import { ExportsService } from "../../foundation/exports/index.js";
import type { IdentityContext } from "../identity-context/index.js";

/**
 * 平台授权总览导出入口：单独成控制器，避免只读总览控制器与导出执行器
 * 经模块公开入口形成循环依赖。权限与登记逻辑仍在导出服务内收口。
 */
@Controller("api/v1/platform/agent-grants")
@RequirePermissions("platform:grant:view", "platform:grant:export")
export class AgentGrantOverviewExportController {
  constructor(
    @Inject(ExportsService) private readonly exports: ExportsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Post("exports")
  @Idempotent("platform.agent-grant-overview.export", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
    }>();
    return request.auth.identityId;
  })
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    201,
    successResponseSchema(exportResultSchema),
    "按当前筛选条件导出授权总览",
  )
  createExport(
    @ZodRequest("body", exportRequestSchema) input: ExportRequest,
  ): Promise<ExportResult> {
    if (input.feature !== "agent-grant-overview") throw new ApiException(90001);
    return this.exports.createPlatform(
      this.cls.get<IdentityContext>("identityContext"),
      input,
    );
  }
}
