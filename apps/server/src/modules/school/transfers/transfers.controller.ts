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
  classSchoolParamsSchema,
  successResponseSchema,
  type TransferApprove,
  type TransferCancel,
  type TransferCreate,
  type TransferListQuery,
  type TransferReject,
  transferApproveSchema,
  transferCancelSchema,
  transferCapabilitiesSchema,
  transferCreateSchema,
  transferListQuerySchema,
  transferListSchema,
  transferParamsSchema,
  transferRejectSchema,
  transferSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { TransfersService } from "./transfers.service.js";

@Controller("api/v1/schools/:schoolId/transfers")
@SchoolScoped()
export class TransfersController {
  constructor(
    @Inject(TransfersService) private readonly service: TransfersService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get()
  @RequirePermissions("school:transfer:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(transferListSchema),
    "转学申请列表",
  )
  list(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", transferListQuerySchema) query: TransferListQuery,
  ) {
    return this.service.list(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }

  @Get("options")
  @RequirePermissions("school:transfer:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(transferCapabilitiesSchema),
    "转学新增能力",
  )
  options() {
    return this.service.capabilities(this.actor());
  }

  @Post()
  @RequirePermissions("school:transfer:create")
  @Idempotent("school.transfer.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(201, successResponseSchema(transferSchema), "发起转入申请")
  apply(
    @Req() request: IncomingMessage,
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("body", transferCreateSchema) input: TransferCreate,
  ) {
    return this.service.apply(params.schoolId, input, this.actor(), {
      traceId: this.cls.getId(),
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
    });
  }

  @Post(":id/approve")
  @HttpCode(200)
  @RequirePermissions("school:transfer:approve")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(transferSchema), "原学校同意转学")
  approve(
    @Req() request: IncomingMessage,
    @ZodRequest("params", transferParamsSchema)
    params: { schoolId: string; id: string },
    @ZodRequest("body", transferApproveSchema) input: TransferApprove,
  ) {
    return this.service.approve(
      params.schoolId,
      params.id,
      input,
      this.actor(),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  @Post(":id/reject")
  @HttpCode(200)
  @RequirePermissions("school:transfer:approve")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(transferSchema), "原学校拒绝转学")
  reject(
    @Req() request: IncomingMessage,
    @ZodRequest("params", transferParamsSchema)
    params: { schoolId: string; id: string },
    @ZodRequest("body", transferRejectSchema) input: TransferReject,
  ) {
    return this.service.reject(
      params.schoolId,
      params.id,
      input,
      this.actor(),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @RequirePermissions("school:transfer:update")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(transferSchema), "发起方撤回转学")
  cancel(
    @Req() request: IncomingMessage,
    @ZodRequest("params", transferParamsSchema)
    params: { schoolId: string; id: string },
    @ZodRequest("body", transferCancelSchema) input: TransferCancel,
  ) {
    return this.service.cancel(
      params.schoolId,
      params.id,
      input,
      this.actor(),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
