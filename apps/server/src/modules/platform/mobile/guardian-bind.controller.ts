import type { IncomingMessage } from "node:http";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
} from "@nestjs/common";
import {
  type BindChildRequest,
  bindChildRequestSchema,
  bindCodeResponseSchema,
  emptyResultSchema,
  guardianChildrenResponseSchema,
  successResponseSchema,
  type UnbindChildRequest,
  unbindChildRequestSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { ApiException } from "../../../api-response.js";
import { AccountAllowed } from "../../../core/auth-policy.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import { GuardianBindService } from "./guardian-bind.service.js";

type MobileRequest = IncomingMessage & {
  auth?: { userId: string; sessionId: string; stage: string; client?: string };
};

/**
 * 家长绑定业务入口（T-206）：绑定码由学生本人管理，
 * 绑定/解绑/孩子列表由已登录 mobile 会话的家长账号操作。
 */
@Controller("api/v1/mobile/guardian")
export class GuardianBindController {
  constructor(
    @Inject(GuardianBindService) private readonly service: GuardianBindService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @AccountAllowed()
  @Get("bind-code")
  @ApiZodResponse(
    200,
    successResponseSchema(bindCodeResponseSchema),
    "查看绑定码",
  )
  bindCode(@Req() request: MobileRequest) {
    return this.service.viewBindCode(this.userId(request));
  }

  @AccountAllowed()
  @Post("bind-code/refresh")
  @HttpCode(200)
  @ApiZodResponse(
    200,
    successResponseSchema(bindCodeResponseSchema),
    "刷新绑定码",
  )
  refreshBindCode(@Req() request: MobileRequest) {
    return this.service.refreshBindCode(this.userId(request));
  }

  @AccountAllowed()
  @Post("bind")
  @HttpCode(201)
  @ApiZodResponse(
    201,
    successResponseSchema(guardianChildrenResponseSchema),
    "绑定孩子",
  )
  async bind(
    @ZodRequest("body", bindChildRequestSchema) input: BindChildRequest,
    @Req() request: MobileRequest,
  ) {
    const child = await this.service.bindChild(
      this.userId(request),
      input,
      this.metadata(request),
    );
    return { items: [child] };
  }

  @AccountAllowed()
  @Delete("unbind")
  @HttpCode(200)
  @ApiZodResponse(200, successResponseSchema(emptyResultSchema), "解绑孩子")
  async unbind(
    @ZodRequest("body", unbindChildRequestSchema) input: UnbindChildRequest,
    @Req() request: MobileRequest,
  ) {
    await this.service.unbindChild(
      this.userId(request),
      input.studentIndexId,
      this.metadata(request),
    );
    return null;
  }

  @AccountAllowed()
  @Get("children")
  @ApiZodResponse(
    200,
    successResponseSchema(guardianChildrenResponseSchema),
    "我的孩子",
  )
  async children(@Req() request: MobileRequest) {
    return { items: await this.service.listChildren(this.userId(request)) };
  }

  private userId(request: MobileRequest) {
    if (!request.auth?.userId) throw new ApiException(10005);
    return request.auth.userId;
  }
  private metadata(request: IncomingMessage) {
    return {
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
      traceId: this.cls.getId(),
    };
  }
}
