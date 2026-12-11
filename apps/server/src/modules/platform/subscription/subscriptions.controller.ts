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
  type SubscriptionQuery,
  type SubscriptionRequestApprove,
  type SubscriptionRequestCreate,
  type SubscriptionRequestQuery,
  type SubscriptionRequestReject,
  schoolAppsSchema,
  subscriptionDetailSchema,
  subscriptionParamsSchema,
  subscriptionQuerySchema,
  subscriptionRequestApproveSchema,
  subscriptionRequestCreateSchema,
  subscriptionRequestOptionsSchema,
  subscriptionRequestParamsSchema,
  subscriptionRequestQuerySchema,
  subscriptionRequestRejectSchema,
  subscriptionRequestSchema,
  subscriptionRequestsSchema,
  subscriptionsSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../identity-context/index.js";
import { SubscriptionRequestsService } from "./subscription-requests.service.js";
import { SubscriptionsService } from "./subscriptions.service.js";
@Controller("api/v1/subscriptions")
@RequirePermissions("platform:subscription:view")
export class SubscriptionsController {
  constructor(
    @Inject(SubscriptionsService)
    private readonly service: SubscriptionsService,
    @Inject(SubscriptionRequestsService)
    private readonly requests: SubscriptionRequestsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get()
  @ApiZodResponse(
    200,
    successResponseSchema(subscriptionsSchema),
    "可见学校的服务列表",
  )
  list(@ZodRequest("query", subscriptionQuerySchema) query: SubscriptionQuery) {
    return this.service.list(
      this.cls.get<IdentityContext>("identityContext"),
      query,
    );
  }
  /** 申请列表落在学校详情之前，避免被 :schoolId 单段路由误匹配。 */
  @Get(":schoolId/requests")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(subscriptionRequestsSchema),
    "学校服务申请与审核记录",
  )
  requestList(
    @ZodRequest("params", subscriptionParamsSchema) params: {
      schoolId: string;
    },
    @ZodRequest("query", subscriptionRequestQuerySchema)
    query: SubscriptionRequestQuery,
  ) {
    return this.requests.list(this.actor(), params.schoolId, query);
  }
  @Get(":schoolId/requests/options")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(subscriptionRequestOptionsSchema),
    "当前身份在本校可提交与审核的学校服务申请能力",
  )
  requestOptions(
    @ZodRequest("params", subscriptionParamsSchema) params: {
      schoolId: string;
    },
  ) {
    return this.requests.options(this.actor(), params.schoolId);
  }
  @Post(":schoolId/requests")
  @RequirePermissions("platform:subscription:create")
  @Idempotent("platform.subscription.request.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(subscriptionRequestSchema),
    "提交开通、续约或变更应用申请并生成待办",
  )
  createRequest(
    @Req() request: IncomingMessage,
    @ZodRequest("params", subscriptionParamsSchema) params: {
      schoolId: string;
    },
    @ZodRequest("body", subscriptionRequestCreateSchema)
    input: SubscriptionRequestCreate,
  ) {
    return this.requests.create(this.actor(), params.schoolId, input, {
      traceId: this.cls.getId(),
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
    });
  }
  @Post(":schoolId/requests/:id/approve")
  @HttpCode(200)
  @RequirePermissions("platform:subscription:approve")
  @Idempotent("platform.subscription.request.approve", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(subscriptionRequestSchema),
    "审核通过后学校应用立即生效",
  )
  approveRequest(
    @Req() request: IncomingMessage,
    @ZodRequest("params", subscriptionRequestParamsSchema)
    params: { schoolId: string; id: string },
    @ZodRequest("body", subscriptionRequestApproveSchema)
    input: SubscriptionRequestApprove,
  ) {
    return this.requests.approve(
      this.actor(),
      params.schoolId,
      params.id,
      input,
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }
  @Post(":schoolId/requests/:id/reject")
  @HttpCode(200)
  @RequirePermissions("platform:subscription:approve")
  @Idempotent("platform.subscription.request.reject", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(subscriptionRequestSchema),
    "驳回学校服务申请",
  )
  rejectRequest(
    @Req() request: IncomingMessage,
    @ZodRequest("params", subscriptionRequestParamsSchema)
    params: { schoolId: string; id: string },
    @ZodRequest("body", subscriptionRequestRejectSchema)
    input: SubscriptionRequestReject,
  ) {
    return this.requests.reject(
      this.actor(),
      params.schoolId,
      params.id,
      input,
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }
  @Get(":schoolId")
  @ApiZodResponse(
    200,
    successResponseSchema(subscriptionDetailSchema),
    "学校服务、应用及历史",
  )
  detail(
    @ZodRequest("params", subscriptionParamsSchema) params: {
      schoolId: string;
    },
  ) {
    return this.service.detail(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
    );
  }
  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
@Controller("api/v1/schools/:schoolId/apps")
@SchoolScoped({ kind: "apps" })
export class SchoolAppsController {
  constructor(
    @Inject(SubscriptionsService)
    private readonly service: SubscriptionsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get()
  @ApiZodResponse(
    200,
    successResponseSchema(schoolAppsSchema),
    "可见学校当前可用应用；不授予业务权限",
  )
  apps(
    @ZodRequest("params", subscriptionParamsSchema) params: {
      schoolId: string;
    },
  ) {
    return this.service.schoolApps(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
    );
  }
}
