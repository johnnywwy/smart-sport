import { Controller, Get, Header, Inject, Post } from "@nestjs/common";
import {
  type AgentGrantOverviewQuery,
  agentGrantOverviewListSchema,
  agentGrantOverviewOptionsSchema,
  agentGrantOverviewQuerySchema,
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
import type { IdentityContext } from "../identity-context/index.js";
import { AgentGrantOverviewService } from "./agent-grant-overview.service.js";

/** 平台代理商授权总览：只读列表与能力接口，真实增改收回留在学校侧。 */
@Controller("api/v1/platform/agent-grants")
@RequirePermissions("platform:grant:view")
export class AgentGrantOverviewController {
  constructor(
    @Inject(AgentGrantOverviewService)
    private readonly service: AgentGrantOverviewService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(agentGrantOverviewListSchema),
    "可见范围内的代理商授权总览",
  )
  list(
    @ZodRequest("query", agentGrantOverviewQuerySchema)
    query: AgentGrantOverviewQuery,
  ) {
    return this.service.list(this.actor(), query);
  }

  @Get("options")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(agentGrantOverviewOptionsSchema),
    "代理商授权总览导出能力",
  )
  options() {
    return this.service.options(this.actor());
  }

  /**
   * 平台导出入口单独要求 export 动作；类级 view 保证仍有可见范围。
   * 幂等范围按身份隔离，重复提交同一筛选只登记一次任务。
   */
  @Post("exports")
  @RequirePermissions("platform:grant:export")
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
    return this.service.createExport(this.actor(), input);
  }

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
