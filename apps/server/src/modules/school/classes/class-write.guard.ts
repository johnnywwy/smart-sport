import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import {
  classCalendarQuerySchema,
  classParamsSchema,
  classSchoolParamsSchema,
  createClassSchema,
  deleteClassSchema,
  restoreClassSchema,
  updateClassSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { invalidRequest } from "../../../api-response.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ClassMutationsService } from "./class-mutations.service.js";
@Injectable()
export class ClassWriteGuard implements CanActivate {
  constructor(
    @Inject(ClassMutationsService)
    private readonly service: ClassMutationsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{
      method: string;
      url?: string;
      originalUrl?: string;
      params: unknown;
      query: unknown;
      body: unknown;
    }>();
    const url = request.url ?? request.originalUrl ?? "";
    const isRestore =
      request.method === "POST" && /\/restore(?:\?|$)/.test(url);
    const action = isRestore
      ? "restore"
      : request.method === "POST"
        ? "create"
        : request.method === "PATCH"
          ? "update"
          : "delete";
    const params = (
      action === "create" ? classSchoolParamsSchema : classParamsSchema
    ).safeParse(request.params);
    const query = classCalendarQuerySchema.safeParse(request.query);
    const body = (
      action === "create"
        ? createClassSchema
        : action === "update"
          ? updateClassSchema
          : action === "restore"
            ? restoreClassSchema
            : deleteClassSchema
    ).safeParse(request.body);
    for (const parsed of [params, query, body])
      if (!parsed.success) throw invalidRequest(parsed.error.issues);
    if (!params.success || !query.success || !body.success) return false;
    await this.service.authorize(
      action,
      params.data.schoolId,
      "id" in params.data && typeof params.data.id === "string"
        ? params.data.id
        : null,
      query.data,
      body.data,
      this.cls.get<IdentityContext>("identityContext"),
    );
    return true;
  }
}
