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
  type PromotionTransferCancel,
  type PromotionTransferConfirm,
  type PromotionTransferListQuery,
  type PromotionTransferReject,
  promotionTransferCancelSchema,
  promotionTransferConfirmSchema,
  promotionTransferListQuerySchema,
  promotionTransferListSchema,
  promotionTransferParamsSchema,
  promotionTransferRejectSchema,
  promotionTransferSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { PromotionTransfersService } from "./promotion-transfers.service.js";

/**
 * 毕业升学转入：与转学管理同一入口、同一特征权限。
 * 目标学校用 approve 确认接收（须选班填学号）；原学校用 update 撤回未确认记录。
 */
@Controller("api/v1/schools/:schoolId/promotion-transfers")
@SchoolScoped()
export class PromotionTransfersController {
  constructor(
    @Inject(PromotionTransfersService)
    private readonly service: PromotionTransfersService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get()
  @RequirePermissions("school:transfer:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(promotionTransferListSchema),
    "毕业升学转入列表",
  )
  list(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", promotionTransferListQuerySchema)
    query: PromotionTransferListQuery,
  ) {
    return this.service.list(params.schoolId, query, this.actor());
  }

  @Post(":id/confirm")
  @HttpCode(200)
  @RequirePermissions("school:transfer:approve")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(promotionTransferSchema),
    "目标学校确认接收毕业生",
  )
  confirm(
    @Req() request: IncomingMessage,
    @ZodRequest("params", promotionTransferParamsSchema)
    params: { schoolId: string; id: string },
    @ZodRequest("body", promotionTransferConfirmSchema)
    input: PromotionTransferConfirm,
  ) {
    return this.service.confirm(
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
  @ApiZodResponse(
    200,
    successResponseSchema(promotionTransferSchema),
    "目标学校拒绝接收",
  )
  reject(
    @Req() request: IncomingMessage,
    @ZodRequest("params", promotionTransferParamsSchema)
    params: { schoolId: string; id: string },
    @ZodRequest("body", promotionTransferRejectSchema)
    input: PromotionTransferReject,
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
  @ApiZodResponse(
    200,
    successResponseSchema(promotionTransferSchema),
    "原学校撤回升学转入",
  )
  cancel(
    @Req() request: IncomingMessage,
    @ZodRequest("params", promotionTransferParamsSchema)
    params: { schoolId: string; id: string },
    @ZodRequest("body", promotionTransferCancelSchema)
    input: PromotionTransferCancel,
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
