import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import {
  batchSetAssignmentsSchema,
  classCalendarQuerySchema,
  classSchoolParamsSchema,
  copyAssignmentsFromLastYearSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { invalidRequest } from "../../../api-response.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { AssignmentMutationsService } from "./assignment-mutations.service.js";

@Injectable()
export class AssignmentWriteGuard implements CanActivate {
  constructor(
    @Inject(AssignmentMutationsService)
    private readonly service: AssignmentMutationsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{
      method: string;
      params: unknown;
      query: unknown;
      body: unknown;
    }>();
    const params = classSchoolParamsSchema.safeParse(request.params);
    const query = classCalendarQuerySchema.safeParse(request.query);
    const body = (
      request.method === "PUT"
        ? batchSetAssignmentsSchema
        : copyAssignmentsFromLastYearSchema
    ).safeParse(request.body);
    for (const parsed of [params, query, body])
      if (!parsed.success) throw invalidRequest(parsed.error.issues);
    if (!params.success || !query.success || !body.success) return false;
    await this.service.authorize(
      params.data.schoolId,
      query.data,
      this.cls.get<IdentityContext>("identityContext"),
    );
    return true;
  }
}
