import type { IncomingMessage } from "node:http";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type CreateTeachingClass,
  classCalendarQuerySchema,
  classSchoolParamsSchema,
  createTeachingClassSchema,
  type DeleteTeachingClass,
  deleteTeachingClassSchema,
  type RestoreTeachingClass,
  restoreTeachingClassSchema,
  type SetTeachingClassStudents,
  setTeachingClassStudentsResultSchema,
  setTeachingClassStudentsSchema,
  successResponseSchema,
  type TeachingClassListQuery,
  type TeachingClassStudentCandidateQuery,
  teachingClassCapabilitiesSchema,
  teachingClassListQuerySchema,
  teachingClassListSchema,
  teachingClassMutationResultSchema,
  teachingClassParamsSchema,
  teachingClassSchema,
  teachingClassStudentCandidateListSchema,
  teachingClassStudentCandidateQuerySchema,
  teachingClassStudentListSchema,
  type UpdateTeachingClass,
  updateTeachingClassSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { TeachingClassMutationsService } from "./teaching-class-mutations.service.js";
import { TeachingClassWriteGuard } from "./teaching-class-write.guard.js";
import { TeachingClassesService } from "./teaching-classes.service.js";

@Controller("api/v1/schools/:schoolId/teaching-classes")
@SchoolScoped()
export class TeachingClassesController {
  constructor(
    @Inject(TeachingClassesService)
    private readonly service: TeachingClassesService,
    @Inject(TeachingClassMutationsService)
    private readonly mutations: TeachingClassMutationsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get("options")
  @RequirePermissions("school:teaching-class:view")
  @ApiZodResponse(
    200,
    successResponseSchema(teachingClassCapabilitiesSchema),
    "教学班操作能力",
  )
  capabilities(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classCalendarQuerySchema) query: ClassCalendarQuery,
  ) {
    return this.service.capabilities(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }

  @Get("student-candidates")
  @RequirePermissions("school:teaching-class:update")
  @ApiZodResponse(
    200,
    successResponseSchema(teachingClassStudentCandidateListSchema),
    "教学班可选在读学生",
  )
  studentCandidates(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", teachingClassStudentCandidateQuerySchema)
    query: TeachingClassStudentCandidateQuery,
  ) {
    return this.service.studentCandidates(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }

  @Get()
  @RequirePermissions("school:teaching-class:view")
  @ApiZodResponse(
    200,
    successResponseSchema(teachingClassListSchema),
    "教学班列表",
  )
  list(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", teachingClassListQuerySchema)
    query: TeachingClassListQuery,
  ) {
    return this.service.list(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }

  @Get(":id")
  @RequirePermissions("school:teaching-class:view")
  @ApiZodResponse(200, successResponseSchema(teachingClassSchema), "教学班详情")
  read(
    @ZodRequest("params", teachingClassParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) query: ClassCalendarQuery,
  ) {
    return this.service.read(
      params.schoolId,
      params.id,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }

  @Get(":id/students")
  @RequirePermissions("school:teaching-class:view")
  @ApiZodResponse(
    200,
    successResponseSchema(teachingClassStudentListSchema),
    "教学班学生名单",
  )
  students(
    @ZodRequest("params", teachingClassParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) query: ClassCalendarQuery,
  ) {
    return this.service.students(
      params.schoolId,
      params.id,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }

  @Post()
  @RequirePermissions("school:teaching-class:create")
  @UseGuards(TeachingClassWriteGuard)
  @Idempotent("school.teaching-class.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(teachingClassMutationResultSchema),
    "新建教学班",
  )
  create(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", createTeachingClassSchema) input: CreateTeachingClass,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.create(
      params.schoolId,
      calendar,
      input,
      this.cls.get<IdentityContext>("identityContext"),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  @Patch(":id")
  @RequirePermissions("school:teaching-class:update")
  @UseGuards(TeachingClassWriteGuard)
  @Idempotent("school.teaching-class.update", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(teachingClassMutationResultSchema),
    "修改教学班",
  )
  update(
    @ZodRequest("params", teachingClassParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", updateTeachingClassSchema) input: UpdateTeachingClass,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.update(
      params.schoolId,
      params.id,
      calendar,
      input,
      this.cls.get<IdentityContext>("identityContext"),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  @Delete(":id")
  @RequirePermissions("school:teaching-class:delete")
  @UseGuards(TeachingClassWriteGuard)
  @ApiZodResponse(
    200,
    successResponseSchema(teachingClassMutationResultSchema),
    "删除教学班",
  )
  delete(
    @ZodRequest("params", teachingClassParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", deleteTeachingClassSchema) input: DeleteTeachingClass,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.delete(
      params.schoolId,
      params.id,
      calendar,
      input,
      this.cls.get<IdentityContext>("identityContext"),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  @Post(":id/restore")
  @HttpCode(200)
  @RequirePermissions("school:teaching-class:delete")
  @UseGuards(TeachingClassWriteGuard)
  @ApiZodResponse(
    200,
    successResponseSchema(teachingClassMutationResultSchema),
    "恢复教学班",
  )
  restore(
    @ZodRequest("params", teachingClassParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", restoreTeachingClassSchema)
    input: RestoreTeachingClass,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.restore(
      params.schoolId,
      params.id,
      calendar,
      input,
      this.cls.get<IdentityContext>("identityContext"),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  @Put(":id/students")
  @RequirePermissions("school:teaching-class:update")
  @UseGuards(TeachingClassWriteGuard)
  @Idempotent("school.teaching-class.students.set", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(setTeachingClassStudentsResultSchema),
    "设置教学班学生名单",
  )
  setStudents(
    @ZodRequest("params", teachingClassParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", setTeachingClassStudentsSchema)
    input: SetTeachingClassStudents,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.setStudents(
      params.schoolId,
      params.id,
      calendar,
      input,
      this.cls.get<IdentityContext>("identityContext"),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }
}
