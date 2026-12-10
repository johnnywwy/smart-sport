import type { IncomingMessage, ServerResponse } from "node:http";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import {
  type ChangePasswordRequest,
  changePasswordRequestSchema,
  type EmailCodeRequest,
  emailCodeRequestSchema,
  emptyResultSchema,
  type ForceLogoutRequest,
  forceLogoutParamsSchema,
  forceLogoutRequestSchema,
  type LoginRequest,
  type LogoutRequest,
  loginRequestSchema,
  loginResponseSchema,
  logoutRequestSchema,
  type RefreshRequest,
  type ResetPasswordRequest,
  refreshAccessTokenSchema,
  refreshRequestSchema,
  resetPasswordRequestSchema,
  successResponseSchema,
  userSessionParamsSchema,
  userSessionsSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { ApiException } from "../../../api-response.js";
import { AccountAllowed, PublicRoute } from "../../../core/auth-policy.js";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SERVER_CONFIG } from "../../../server-config.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../identity-context/index.js";
import { AuthService } from "./auth.service.js";
import { readRefreshCookie, writeRefreshCookie } from "./refresh-cookie.js";

@Controller("api/v1/auth")
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SERVER_CONFIG) private readonly config: ServerConfig,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @PublicRoute()
  @Post("login")
  @HttpCode(200)
  @ApiZodResponse(
    200,
    successResponseSchema(loginResponseSchema),
    "账号密码登录",
  )
  async login(
    @ZodRequest("body", loginRequestSchema) input: LoginRequest,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    response.setHeader("Cache-Control", "no-store");
    const result = await this.auth.login(input, {
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
      traceId: this.cls.getId(),
    });
    writeRefreshCookie(
      response,
      result.refreshToken,
      this.config.NODE_ENV === "production",
      undefined,
      input.client,
    );
    return result.body;
  }
  @PublicRoute()
  @Post("refresh")
  @HttpCode(200)
  @ApiZodResponse(
    200,
    successResponseSchema(refreshAccessTokenSchema),
    "轮换刷新令牌",
  )
  async refresh(
    @ZodRequest("body", refreshRequestSchema)
    input: RefreshRequest,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const client = input.client;
    try {
      const result = await this.auth.refresh(
        readRefreshCookie(request.headers.cookie, client),
        client,
      );
      writeRefreshCookie(
        response,
        result.refreshToken,
        this.config.NODE_ENV === "production",
        result.maxAge,
        client,
      );
      return result.body;
    } catch (error) {
      if (error instanceof ApiException && error.code === 10005)
        writeRefreshCookie(
          response,
          null,
          this.config.NODE_ENV === "production",
          undefined,
          client,
        );
      throw error;
    }
  }

  @PublicRoute()
  @Post("logout")
  @HttpCode(200)
  @ApiZodResponse(200, successResponseSchema(emptyResultSchema), "退出当前会话")
  async logout(
    @ZodRequest("body", logoutRequestSchema)
    input: LogoutRequest,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const client = input.client;
    await this.auth.logout(readRefreshCookie(request.headers.cookie, client), {
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
      traceId: this.cls.getId(),
    });
    writeRefreshCookie(
      response,
      null,
      this.config.NODE_ENV === "production",
      undefined,
      client,
    );
    return null;
  }

  @AccountAllowed()
  @Post("change-password")
  @HttpCode(200)
  @ApiZodResponse(
    200,
    successResponseSchema(emptyResultSchema),
    "修改当前账号密码",
  )
  async changePassword(
    @ZodRequest("body", changePasswordRequestSchema)
    input: ChangePasswordRequest,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    try {
      await this.auth.changePassword(
        readRefreshCookie(request.headers.cookie, input.client),
        readBearerToken(request.headers.authorization),
        input,
        {
          ip: request.socket.remoteAddress ?? "unknown",
          userAgent: request.headers["user-agent"] ?? "",
          traceId: this.cls.getId(),
        },
      );
      response.setHeader("Cache-Control", "no-store");
      return null;
    } catch (error) {
      if (error instanceof ApiException && error.code === 10005) {
        writeRefreshCookie(
          response,
          null,
          this.config.NODE_ENV === "production",
          undefined,
          input.client,
        );
      }
      throw error;
    }
  }
  @AccountAllowed()
  @Get("sessions")
  @ApiZodResponse(
    200,
    successResponseSchema(userSessionsSchema),
    "我的在线会话",
  )
  listSessions(@Req() request: AuthenticatedRequestLike) {
    const claims = requireClaims(request);
    return this.auth.listMySessions({
      userId: claims.userId,
      sessionId: claims.sessionId,
    });
  }

  @AccountAllowed()
  @Delete("sessions/:id")
  @HttpCode(200)
  @ApiZodResponse(
    200,
    successResponseSchema(emptyResultSchema),
    "下线我的其他会话",
  )
  revokeSession(
    @Param() rawParams: unknown,
    @Req() request: AuthenticatedRequestLike,
  ) {
    const claims = requireClaims(request);
    const params = userSessionParamsSchema.parse(rawParams);
    return this.auth
      .revokeMySession(
        { userId: claims.userId, sessionId: claims.sessionId },
        params.id,
        this.metadata(request),
      )
      .then(() => null);
  }

  @RequirePermissions("org:member:update")
  @Post("users/:id/force-logout")
  @HttpCode(200)
  @ApiZodResponse(
    200,
    successResponseSchema(emptyResultSchema),
    "管理员强制下线",
  )
  async forceLogout(
    @Param() rawParams: unknown,
    @ZodRequest("body", forceLogoutRequestSchema) input: ForceLogoutRequest,
    @Req() request: AuthenticatedRequestLike,
  ) {
    const params = forceLogoutParamsSchema.parse(rawParams);
    const actor = this.cls.get<IdentityContext>("identityContext");
    if (!actor) throw new ApiException(11101);
    await this.auth.forceLogout(
      actor,
      params.id,
      input.orgId,
      this.metadata(request),
    );
    return null;
  }

  @PublicRoute()
  @Post("email-code")
  @HttpCode(200)
  @ApiZodResponse(
    200,
    successResponseSchema(emptyResultSchema),
    "发送邮箱验证码",
  )
  async emailCode(
    @ZodRequest("body", emailCodeRequestSchema) input: EmailCodeRequest,
  ) {
    await this.auth.sendEmailCode(input);
    return null;
  }

  @PublicRoute()
  @Post("reset-password")
  @HttpCode(200)
  @ApiZodResponse(
    200,
    successResponseSchema(emptyResultSchema),
    "邮箱验证码重置密码",
  )
  async resetPassword(
    @ZodRequest("body", resetPasswordRequestSchema) input: ResetPasswordRequest,
    @Req() request: IncomingMessage,
  ) {
    await this.auth.resetPassword(input, this.metadata(request));
    return null;
  }

  private metadata(request: IncomingMessage) {
    return {
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
      traceId: this.cls.getId(),
    };
  }
}

type AuthenticatedRequestLike = IncomingMessage & {
  auth?: {
    userId: string;
    sessionId: string;
    tokenVersion: number;
    stage: string;
    identityId?: string;
  };
};

function requireClaims(request: AuthenticatedRequestLike) {
  if (!request.auth) throw new ApiException(10005);
  return request.auth;
}

function readBearerToken(header: string | undefined) {
  const match =
    /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(
      header ?? "",
    );
  return match?.[1];
}
