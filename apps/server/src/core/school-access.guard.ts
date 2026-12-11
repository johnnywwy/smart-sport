import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ClsService } from "nestjs-cls";
import { ApiException } from "../api-response.js";
import { routePermissions } from "./permission.guard.js";
import { SCHOOL_SCOPED, type SchoolAccessKind } from "./school-scoped.js";

export const SCHOOL_ACCESS_POLICY = Symbol("SCHOOL_ACCESS_POLICY");
export type SchoolAccessActor = {
  identityId: string;
  userId: string;
  tokenVersion: number;
  client: "admin" | "mobile";
};
export type SchoolAccessRule = ReturnType<typeof routePermissions> & {
  kind: SchoolAccessKind;
  method: string;
};
export type SchoolAccessPolicy = {
  authorize(
    actor: SchoolAccessActor,
    schoolId: unknown,
    rule: SchoolAccessRule,
  ): Promise<SchoolAccessActor>;
};

/** 在所有幂等与上传拦截器之前验证学校边界；策略由业务层装配。 */
@Injectable()
export class SchoolAccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ClsService) private readonly cls: ClsService,
    @Inject(SCHOOL_ACCESS_POLICY) private readonly policy: SchoolAccessPolicy,
  ) {}

  async canActivate(context: ExecutionContext) {
    const scoped = this.reflector.getAllAndOverride<{
      kind: SchoolAccessKind;
    }>(SCHOOL_SCOPED, [context.getHandler(), context.getClass()]);
    if (!scoped) return true;
    const actor = this.cls.get<SchoolAccessActor | undefined>(
      "identityContext",
    );
    if (!actor) throw new ApiException(11101);
    const request = context.switchToHttp().getRequest<{
      params?: { schoolId?: unknown };
      method: string;
    }>();
    const fresh = await this.policy.authorize(actor, request.params?.schoolId, {
      ...routePermissions(this.reflector, context),
      kind: scoped.kind,
      method: request.method,
    });
    this.cls.set("identityContext", fresh);
    return true;
  }
}
