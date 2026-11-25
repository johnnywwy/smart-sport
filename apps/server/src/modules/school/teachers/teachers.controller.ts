import type { IncomingMessage } from "node:http";
import {
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  type AssignmentListQuery,
  assignmentListQuerySchema,
  assignmentListSchema,
  type ClassCalendarQuery,
  type CreateTeacher,
  classCalendarQuerySchema,
  classSchoolParamsSchema,
  createTeacherSchema,
  type DeleteTeacher,
  deleteTeacherSchema,
  successResponseSchema,
  type TeacherListQuery,
  teacherListQuerySchema,
  teacherListSchema,
  teacherMutationResultSchema,
  teacherParamsSchema,
  teacherSchema,
  type UpdateTeacher,
  updateTeacherSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { TeacherMutationsService } from "./teacher-mutations.service.js";
import { TeacherWriteGuard } from "./teacher-write.guard.js";
import { TeachersService } from "./teachers.service.js";

@Controller("api/v1/schools/:schoolId")
@SchoolScoped()
export class TeachersController {
  constructor(
    @Inject(TeachersService) private readonly service: TeachersService,
    @Inject(TeacherMutationsService)
    private readonly mutations: TeacherMutationsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Post("teachers")
  @Header("Cache-Control", "no-store")
  @RequirePermissions("school:teacher:create")
  @Idempotent("school.teacher.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(teacherMutationResultSchema),
    "新增教师",
  )
  create(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("body", createTeacherSchema) input: CreateTeacher,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.create(
      params.schoolId,
      input,
      this.cls.get<IdentityContext>("identityContext"),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }
  @Get("teachers")
  @RequirePermissions("school:teacher:view")
  @ApiZodResponse(200, successResponseSchema(teacherListSchema), "教师列表")
  list(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", teacherListQuerySchema) query: TeacherListQuery,
  ) {
    return this.service.teachers(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }
  @Get("teachers/:id")
  @RequirePermissions("school:teacher:view")
  @ApiZodResponse(200, successResponseSchema(teacherSchema), "教师详情")
  read(
    @ZodRequest("params", teacherParamsSchema) params: {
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
  @Patch("teachers/:id")
  @RequirePermissions("school:teacher:update")
  @UseGuards(TeacherWriteGuard)
  @Idempotent("school.teacher.update", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(teacherMutationResultSchema),
    "修改教师资料",
  )
  update(
    @ZodRequest("params", teacherParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", updateTeacherSchema) input: UpdateTeacher,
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
  @Delete("teachers/:id")
  @RequirePermissions("school:teacher:delete")
  @UseGuards(TeacherWriteGuard)
  @ApiZodResponse(
    200,
    successResponseSchema(teacherMutationResultSchema),
    "停用教师",
  )
  delete(
    @ZodRequest("params", teacherParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", deleteTeacherSchema) input: DeleteTeacher,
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
  @Get("assignments")
  @RequirePermissions("school:teacher:view")
  @ApiZodResponse(200, successResponseSchema(assignmentListSchema), "任课列表")
  assignments(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", assignmentListQuerySchema) query: AssignmentListQuery,
  ) {
    return this.service.assignments(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }
}
