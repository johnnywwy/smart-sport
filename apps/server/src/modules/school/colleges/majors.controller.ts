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
  type CreateMajor,
  collegeMutationResultSchema,
  collegeParamsSchema,
  collegeSchoolParamsSchema,
  createMajorSchema,
  type DeleteCollegeResource,
  deleteCollegeResourceSchema,
  type MajorListQuery,
  majorListQuerySchema,
  majorListSchema,
  majorSchema,
  type RestoreCollegeResource,
  restoreCollegeResourceSchema,
  successResponseSchema,
  type UpdateMajor,
  updateMajorSchema,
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
@Controller("api/v1/schools/:schoolId/majors")
@SchoolScoped()
@SetMetadata(COLLEGE_KIND, "major")
export class MajorsController {
  constructor(
    @Inject(CollegesService) private readonly service: CollegesService,
    @Inject(CollegeMutationsService)
    private readonly mutations: CollegeMutationsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get()
  @RequirePermissions("school:college:view")
  @ApiZodResponse(200, successResponseSchema(majorListSchema), "专业列表")
  list(
    @ZodRequest("params", collegeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", majorListQuerySchema) q: MajorListQuery,
  ) {
    return this.service.list("major", p.schoolId, q, this.actor());
  }
  @Get(":id")
  @RequirePermissions("school:college:view")
  @ApiZodResponse(200, successResponseSchema(majorSchema), "专业详情")
  read(
    @ZodRequest("params", collegeParamsSchema) p: {
      schoolId: string;
      id: string;
    },
  ) {
    return this.service.read("major", p.schoolId, p.id, this.actor());
  }
  @Post()
  @RequirePermissions("school:college:create")
  @UseGuards(CollegeWriteGuard)
  @Idempotent("school.major.create", (context) => {
    const r = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id?: string };
    }>();
    return `${r.auth.identityId}:${r.params.schoolId.toLowerCase()}:${r.params.id?.toLowerCase() ?? "new"}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(collegeMutationResultSchema),
    "专业写入结果",
  )
  create(
    @ZodRequest("params", collegeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("body", createMajorSchema) input: CreateMajor,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.write(
      { kind: "major", action: "create", ...p, input },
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
  @Idempotent("school.major.update", (context) => {
    const r = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id?: string };
    }>();
    return `${r.auth.identityId}:${r.params.schoolId.toLowerCase()}:${r.params.id?.toLowerCase() ?? "new"}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(collegeMutationResultSchema),
    "专业写入结果",
  )
  update(
    @ZodRequest("params", collegeParamsSchema) p: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", updateMajorSchema) input: UpdateMajor,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.write(
      { kind: "major", action: "update", ...p, input },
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
    "专业写入结果",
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
      { kind: "major", action: "delete", ...p, input },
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
    "专业恢复结果",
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
      { kind: "major", action: "restore", ...p, input },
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
