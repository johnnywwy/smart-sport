import { Controller, Get, Inject } from "@nestjs/common";
import {
  type AssignmentListQuery,
  assignmentListQuerySchema,
  assignmentListSchema,
  type ClassCalendarQuery,
  classCalendarQuerySchema,
  classSchoolParamsSchema,
  successResponseSchema,
  type TeacherListQuery,
  teacherListQuerySchema,
  teacherListSchema,
  teacherParamsSchema,
  teacherSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { TeachersService } from "./teachers.service.js";

@Controller("api/v1/schools/:schoolId")
@SchoolScoped()
@RequirePermissions("school:teacher:view")
export class TeachersController {
  constructor(
    @Inject(TeachersService) private readonly service: TeachersService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get("teachers")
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
  @Get("assignments")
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
