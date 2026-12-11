import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import {
  collegeParamsSchema,
  collegeSchoolParamsSchema,
  createCollegeSchema,
  createMajorSchema,
  deleteCollegeResourceSchema,
  restoreCollegeResourceSchema,
  updateCollegeSchema,
  updateMajorSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { invalidRequest } from "../../../api-response.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { CollegeMutationsService } from "./college-mutations.service.js";
import type { CollegeKind } from "./colleges.repository.js";
export const COLLEGE_KIND = "schoolStructureKind";
@Injectable()
export class CollegeWriteGuard implements CanActivate {
  constructor(
    @Inject(CollegeMutationsService)
    private readonly service: CollegeMutationsService,
    @Inject(ClsService) private readonly cls: ClsService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{
      method: string;
      params: unknown;
      body: unknown;
      url?: string;
      originalUrl?: string;
    }>();
    const kind = this.reflector.getAllAndOverride<CollegeKind>(COLLEGE_KIND, [
      context.getHandler(),
      context.getClass(),
    ]);
    const isRestore =
      request.method === "POST" &&
      /\/restore(?:\?|$)/.test(request.url ?? request.originalUrl ?? "");
    const action = isRestore
      ? "restore"
      : request.method === "POST"
        ? "create"
        : request.method === "PATCH"
          ? "update"
          : "delete";
    const params = (
      action === "create" ? collegeSchoolParamsSchema : collegeParamsSchema
    ).safeParse(request.params);
    const schema =
      action === "delete" || action === "restore"
        ? action === "restore"
          ? restoreCollegeResourceSchema
          : deleteCollegeResourceSchema
        : kind === "college"
          ? action === "create"
            ? createCollegeSchema
            : updateCollegeSchema
          : action === "create"
            ? createMajorSchema
            : updateMajorSchema;
    const body = schema.safeParse(request.body);
    for (const parsed of [params, body])
      if (!parsed.success) throw invalidRequest(parsed.error.issues);
    if (!params.success || !body.success) return false;
    await this.service.authorize(
      {
        kind,
        action,
        schoolId: params.data.schoolId,
        ...("id" in params.data ? { id: params.data.id as string } : {}),
        input: body.data,
      },
      this.cls.get<IdentityContext>("identityContext"),
    );
    return true;
  }
}
