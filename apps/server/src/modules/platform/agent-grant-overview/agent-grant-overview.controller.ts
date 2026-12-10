import { Controller, Get, Header, Inject } from "@nestjs/common";
import {
  type AgentGrantOverviewQuery,
  agentGrantOverviewListSchema,
  agentGrantOverviewOptionsSchema,
  agentGrantOverviewQuerySchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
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

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
