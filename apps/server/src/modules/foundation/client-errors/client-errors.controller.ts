import {
  Controller,
  Headers,
  HttpCode,
  Inject,
  Optional,
  Post,
} from "@nestjs/common";
import {
  type ClientErrorReport,
  clientErrorAcceptedSchema,
  clientErrorReportSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { PublicRoute } from "../../../core/auth-policy.js";
import {
  ACCESS_TOKEN_VERIFIER,
  type AccessTokenVerifier,
  AUTH_CONTEXT_LOADER,
  type AuthContextLoader,
} from "../../../core/authenticated.guard.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ClientErrorsService } from "./client-errors.service.js";

/**
 * 登录态可选：白屏发生在登录前也要能上报；未登录时不要求功能权限，
 * 但只接摘要落库，不触发任何业务动作。登录后由全局守卫补身份归属。
 */
@PublicRoute()
@Controller("api/v1/client-errors")
export class ClientErrorsController {
  constructor(
    @Inject(ClientErrorsService) private readonly service: ClientErrorsService,
    @Inject(ClsService) private readonly cls: ClsService,
    @Optional()
    @Inject(ACCESS_TOKEN_VERIFIER)
    private readonly tokens?: AccessTokenVerifier,
    @Optional()
    @Inject(AUTH_CONTEXT_LOADER)
    private readonly contexts?: AuthContextLoader,
  ) {}

  @Post()
  @HttpCode(202)
  @ApiZodResponse(
    202,
    successResponseSchema(clientErrorAcceptedSchema),
    "前端错误已受理",
  )
  async report(
    @ZodRequest("body", clientErrorReportSchema) input: ClientErrorReport,
    @Headers("authorization") authorization?: string,
  ) {
    const actor =
      this.cls.get<IdentityContext>("identityContext") ??
      (await this.actorFromToken(authorization));
    return this.service.report(input, actor);
  }

  /** 公开路由不经身份守卫；带合法令牌时补归属，解析失败按未登录落库，不拦截上报本身。 */
  private async actorFromToken(authorization?: string) {
    if (!this.tokens || !this.contexts) return undefined;
    const match = /^Bearer (\S+)$/.exec(authorization ?? "");
    if (!match?.[1]) return undefined;
    try {
      const claims = await this.tokens.verify(match[1]);
      if (claims?.stage !== "identity") return undefined;
      return await this.contexts.authenticate(claims);
    } catch {
      return undefined;
    }
  }
}
