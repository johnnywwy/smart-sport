import type { IncomingMessage } from "node:http";
import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import {
  type FeatureToggleDelete,
  type FeatureToggleSet,
  featureToggleDeleteSchema,
  featureToggleListSchema,
  featureToggleSchema,
  featureToggleSetSchema,
  idSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../identity-context/index.js";
import { FeatureTogglesService } from "./feature-toggles.service.js";

/** 功能开关管理挂系统管理下：查看需 view，设置/删除需 update 且带幂等键。 */
@Controller("api/v1/feature-toggles")
export class FeatureTogglesController {
  constructor(
    @Inject(FeatureTogglesService)
    private readonly service: FeatureTogglesService,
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
  @RequirePermissions("system:feature-toggle:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(featureToggleListSchema),
    "功能开关列表",
  )
  list() {
    return this.service.list(this.actor());
  }

  @Post()
  @RequirePermissions("system:feature-toggle:update")
  @HttpCode(200)
  @Idempotent("platform.feature-toggle.set", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      body?: {
        scope?: string;
        targetId?: string;
        appCode?: string;
        featureCode?: string;
      };
    }>();
    const b = request.body ?? {};
    return `${request.auth.identityId}:${b.scope ?? ""}:${(b.targetId ?? "").toLowerCase()}:${b.appCode ?? ""}:${b.featureCode ?? ""}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(featureToggleSchema),
    "设置功能开关",
  )
  set(
    @Req() request: IncomingMessage,
    @ZodRequest("body", featureToggleSetSchema) input: FeatureToggleSet,
  ) {
    return this.service.set(this.actor(), input, this.metadata(request));
  }

  @Delete(":id")
  @RequirePermissions("system:feature-toggle:update")
  @HttpCode(200)
  @Idempotent("platform.feature-toggle.delete", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { id: string };
    }>();
    return `${request.auth.identityId}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(featureToggleSchema),
    "删除功能开关恢复默认开启",
  )
  remove(
    @Req() request: IncomingMessage,
    @Param("id") id: string,
    @ZodRequest("body", featureToggleDeleteSchema) input: FeatureToggleDelete,
  ) {
    return this.service.remove(
      this.actor(),
      idSchema.parse(id),
      input,
      this.metadata(request),
    );
  }
}
