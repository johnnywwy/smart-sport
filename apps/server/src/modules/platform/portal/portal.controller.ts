import { Controller, Get, Header, Inject } from "@nestjs/common";
import {
  type PortalKpiQuery,
  portalKpiQuerySchema,
  portalKpisSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../identity-context/index.js";
import { PortalService } from "./portal.service.js";

/**
 * 工作台指标（spec 13 §2）：登录即可用，不设单独权限门槛；
 * 无对应数据权限的指标由服务层收口为 0，不泄露范围外数量。
 */
@Controller("api/v1/portal")
export class PortalController {
  constructor(
    @Inject(PortalService) private readonly service: PortalService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get("kpis")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(portalKpisSchema), "工作台指标")
  kpis(@ZodRequest("query", portalKpiQuerySchema) query: PortalKpiQuery) {
    return this.service.kpis(
      this.cls.get<IdentityContext>("identityContext"),
      query.module,
    );
  }
}
