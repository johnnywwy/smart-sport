import type { IncomingMessage, ServerResponse } from "node:http";
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import {
  loginResponseSchema,
  type SchoolSearchQuery,
  type StudentLoginRequest,
  schoolSearchQuerySchema,
  schoolSearchResponseSchema,
  studentLoginRequestSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { PublicRoute } from "../../../core/auth-policy.js";
import { SERVER_CONFIG } from "../../../server-config.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import { writeRefreshCookie } from "../auth/index.js";
import { MobileAuthService } from "./mobile-auth.service.js";

/**
 * 移动登录公开入口（T-205）：学校搜索与学生登录都不需要令牌，
 * 但受全局限流与学生失败计数约束；Cookie 与账号登录同路径、按 mobile 端分名。
 */
@Controller("api/v1/mobile")
export class MobileAuthController {
  constructor(
    @Inject(MobileAuthService) private readonly auth: MobileAuthService,
    @Inject(SERVER_CONFIG) private readonly config: ServerConfig,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @PublicRoute()
  @Get("schools/search")
  @ApiZodResponse(
    200,
    successResponseSchema(schoolSearchResponseSchema),
    "按关键字搜索学校",
  )
  searchSchools(
    @ZodRequest("query", schoolSearchQuerySchema) query: SchoolSearchQuery,
  ) {
    return this.auth.searchSchools(query.keyword);
  }

  @PublicRoute()
  @Post("student-login")
  @HttpCode(200)
  @ApiZodResponse(200, successResponseSchema(loginResponseSchema), "学生登录")
  async studentLogin(
    @ZodRequest("body", studentLoginRequestSchema) input: StudentLoginRequest,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    response.setHeader("Cache-Control", "no-store");
    const result = await this.auth.studentLogin(input, {
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
      traceId: this.cls.getId(),
    });
    writeRefreshCookie(
      response,
      result.refreshToken,
      this.config.NODE_ENV === "production",
      undefined,
      "mobile",
    );
    return result.body;
  }
}
