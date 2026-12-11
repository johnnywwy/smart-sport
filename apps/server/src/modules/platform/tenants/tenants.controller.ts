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
  successResponseSchema,
  type Tenant,
  type TenantExportResult,
  type TenantListQuery,
  type TenantVersionInput,
  tenantExportRequestSchema,
  tenantExportResultSchema,
  tenantListQuerySchema,
  tenantListSchema,
  tenantParamsSchema,
  tenantSchema,
  tenantVersionSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../identity-context/index.js";
import { TenantsService } from "./tenants.service.js";

/**
 * 学校库生命周期入口挂在平台身份之下，不走单校路径守卫：
 * 导出与归档用 subscription:update，销毁用 subscription:approve，
 * 详情与列表用 onboarding:view；动作权限在 Service 内按动作重新核验。
 */
@Controller("api/v1/tenants")
export class TenantsController {
  constructor(
    @Inject(TenantsService) private readonly service: TenantsService,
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

  @Get()
  @RequirePermissions("platform:onboarding:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(tenantListSchema),
    "学校库状态列表",
  )
  list(@ZodRequest("query", tenantListQuerySchema) query: TenantListQuery) {
    return this.service.list(this.actor(), query);
  }

  @Get(":schoolId")
  @RequirePermissions("platform:onboarding:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(tenantSchema), "学校库详情")
  detail(
    @ZodRequest("params", tenantParamsSchema) params: { schoolId: string },
  ) {
    return this.service.detail(this.actor(), params.schoolId);
  }

  @Post(":schoolId/export")
  @RequirePermissions("platform:subscription:update")
  @Idempotent("platform.tenant.export", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(tenantExportResultSchema),
    "登记学校库全量导出任务",
  )
  exportSchool(
    @Req() request: IncomingMessage,
    @ZodRequest("params", tenantParamsSchema) params: { schoolId: string },
    @ZodRequest("body", tenantExportRequestSchema) _input: unknown,
  ): Promise<TenantExportResult> {
    return this.service.exportSchool(
      this.actor(),
      params.schoolId,
      this.metadata(request),
    );
  }

  @Post(":schoolId/archive")
  @RequirePermissions("platform:subscription:update")
  @HttpCode(200)
  @Idempotent("platform.tenant.archive", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(200, successResponseSchema(tenantSchema), "归档学校库")
  archive(
    @Req() request: IncomingMessage,
    @ZodRequest("params", tenantParamsSchema) params: { schoolId: string },
    @ZodRequest("body", tenantVersionSchema) input: TenantVersionInput,
  ): Promise<Tenant> {
    return this.service.archive(
      this.actor(),
      params.schoolId,
      input.version,
      this.metadata(request),
    );
  }

  @Post(":schoolId/destroy")
  @RequirePermissions("platform:subscription:approve")
  @HttpCode(200)
  @Idempotent("platform.tenant.destroy", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(200, successResponseSchema(tenantSchema), "销毁学校库")
  destroy(
    @Req() request: IncomingMessage,
    @ZodRequest("params", tenantParamsSchema) params: { schoolId: string },
    @ZodRequest("body", tenantVersionSchema) input: TenantVersionInput,
  ): Promise<Tenant> {
    return this.service.destroy(
      this.actor(),
      params.schoolId,
      input.version,
      this.metadata(request),
    );
  }
}
