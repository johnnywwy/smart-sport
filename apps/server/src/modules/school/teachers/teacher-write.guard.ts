import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import {
  classCalendarQuerySchema,
  deleteTeacherSchema,
  restoreTeacherSchema,
  teacherParamsSchema,
  updateTeacherSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { invalidRequest } from "../../../api-response.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { TeacherMutationsService } from "./teacher-mutations.service.js";

@Injectable()
export class TeacherWriteGuard implements CanActivate {
  constructor(
    @Inject(TeacherMutationsService)
    private readonly service: TeacherMutationsService,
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
      : request.method === "PATCH"
        ? "update"
        : "delete";
    const params = teacherParamsSchema.safeParse(request.params);
    const query = classCalendarQuerySchema.safeParse(request.query);
    const body = (
      action === "update"
        ? updateTeacherSchema
        : action === "restore"
          ? restoreTeacherSchema
          : deleteTeacherSchema
    ).safeParse(request.body);
    for (const parsed of [params, query, body])
      if (!parsed.success) throw invalidRequest(parsed.error.issues);
    if (!params.success || !query.success || !body.success) return false;
    await this.service.authorize(
      action,
      params.data.schoolId,
      params.data.id,
      query.data,
      this.cls.get<IdentityContext>("identityContext"),
    );
    return true;
  }
}
