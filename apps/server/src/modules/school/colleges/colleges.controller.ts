import type { IncomingMessage } from "node:http";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
  SetMetadata,
  UseGuards,
} from "@nestjs/common";
import {
  type CollegeCapabilitiesQuery,
  type CollegeListQuery,
  type CreateCollege,
  collegeCapabilitiesQuerySchema,
  collegeCapabilitiesSchema,
  collegeListQuerySchema,
  collegeListSchema,
  collegeMutationResultSchema,
  collegeParamsSchema,
  collegeSchema,
  collegeSchoolParamsSchema,
  createCollegeSchema,
  type DeleteCollegeResource,
  deleteCollegeResourceSchema,
  type RestoreCollegeResource,
  restoreCollegeResourceSchema,
  successResponseSchema,
  type UpdateCollege,
  updateCollegeSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { CollegeMutationsService } from "./college-mutations.service.js";
import { COLLEGE_KIND, CollegeWriteGuard } from "./college-write.guard.js";
import { CollegesService } from "./colleges.service.js";
@Controller("api/v1/schools/:schoolId/colleges")
@SchoolScoped()
@SetMetadata(COLLEGE_KIND, "college")
export class CollegesController {
  constructor(
    @Inject(CollegesService) private readonly service: CollegesService,
    @Inject(CollegeMutationsService)
    private readonly mutations: CollegeMutationsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get()
  @RequirePermissions("school:college:view")
  @ApiZodResponse(200, successResponseSchema(collegeListSchema), "学院列表")
  list(
    @ZodRequest("params", collegeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", collegeListQuerySchema) q: CollegeListQuery,
  ) {
    return this.service.list("college", p.schoolId, q, this.actor());
  }
  @Get("options")
  @RequirePermissions("school:college:view")
  @ApiZodResponse(
    200,
    successResponseSchema(collegeCapabilitiesSchema),
    "院系新增能力",
  )
  capabilities(
    @ZodRequest("params", collegeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", collegeCapabilitiesQuerySchema)
    query: CollegeCapabilitiesQuery,
  ) {
    return this.service.capabilities(p.schoolId, query, this.actor());
  }
  @Get(":id")
  @RequirePermissions("school:college:view")
  @ApiZodResponse(200, successResponseSchema(collegeSchema), "学院详情")
  read(
    @ZodRequest("params", collegeParamsSchema) p: {
      schoolId: string;
      id: string;
    },
  ) {
    return this.service.read("college", p.schoolId, p.id, this.actor());
  }
  @Post()
  @RequirePermissions("school:college:create")
  @UseGuards(CollegeWriteGuard)
  @Idempotent("school.college.create", (context) => {
    const r = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id?: string };
    }>();
    return `${r.auth.identityId}:${r.params.schoolId.toLowerCase()}:${r.params.id?.toLowerCase() ?? "new"}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(collegeMutationResultSchema),
    "学院写入结果",
  )
  create(
    @ZodRequest("params", collegeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("body", createCollegeSchema) input: CreateCollege,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.write(
      { kind: "college", action: "create", ...p, input },
      this.actor(),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }
  @Patch(":id")
  @RequirePermissions("school:college:update")
  @UseGuards(CollegeWriteGuard)
  @Idempotent("school.college.update", (context) => {
    const r = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id?: string };
    }>();
    return `${r.auth.identityId}:${r.params.schoolId.toLowerCase()}:${r.params.id?.toLowerCase() ?? "new"}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(collegeMutationResultSchema),
    "学院写入结果",
  )
  update(
    @ZodRequest("params", collegeParamsSchema) p: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", updateCollegeSchema) input: UpdateCollege,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.write(
      { kind: "college", action: "update", ...p, input },
      this.actor(),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }
  @Delete(":id")
  @RequirePermissions("school:college:delete")
  @UseGuards(CollegeWriteGuard)
  @ApiZodResponse(
    200,
    successResponseSchema(collegeMutationResultSchema),
    "学院写入结果",
  )
  delete(
    @ZodRequest("params", collegeParamsSchema) p: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", deleteCollegeResourceSchema)
    input: DeleteCollegeResource,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.write(
      { kind: "college", action: "delete", ...p, input },
      this.actor(),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }
  @Post(":id/restore")
  @HttpCode(200)
  @RequirePermissions("school:college:delete")
  @UseGuards(CollegeWriteGuard)
  @ApiZodResponse(
    200,
    successResponseSchema(collegeMutationResultSchema),
    "学院恢复结果",
  )
  restore(
    @ZodRequest("params", collegeParamsSchema) p: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", restoreCollegeResourceSchema)
    input: RestoreCollegeResource,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.write(
      { kind: "college", action: "restore", ...p, input },
      this.actor(),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
