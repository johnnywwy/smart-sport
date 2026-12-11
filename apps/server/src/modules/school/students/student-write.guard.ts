import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import {
  classCalendarQuerySchema,
  classSchoolParamsSchema,
  createStudentSchema,
  deleteStudentSchema,
  restoreStudentSchema,
  studentParamsSchema,
  updateStudentSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { invalidRequest } from "../../../api-response.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { StudentMutationsService } from "./student-mutations.service.js";

@Injectable()
export class StudentWriteGuard implements CanActivate {
  constructor(
    @Inject(StudentMutationsService)
    private readonly service: StudentMutationsService,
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
        : request.method === "DELETE"
          ? "delete"
          : "update";
    const params = (
      action === "create" ? classSchoolParamsSchema : studentParamsSchema
    ).safeParse(request.params);
    const query = classCalendarQuerySchema.safeParse(request.query);
    const body = (
      isRestore
        ? restoreStudentSchema
        : request.method === "POST"
          ? createStudentSchema
          : request.method === "PATCH"
            ? updateStudentSchema
            : deleteStudentSchema
    ).safeParse(request.body);
    for (const parsed of [params, query, body])
      if (!parsed.success) throw invalidRequest(parsed.error.issues);
    if (!params.success || !query.success || !body.success) return false;
    const targetId =
      "id" in params.data && typeof params.data.id === "string"
        ? params.data.id
        : undefined;
    await this.service.authorize(
      action,
      params.data.schoolId,
      query.data,
      this.cls.get<IdentityContext>("identityContext"),
      targetId,
    );
    return true;
  }
}
