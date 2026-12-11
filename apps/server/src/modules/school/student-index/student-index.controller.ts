import { Controller, HttpCode, Inject, Post } from "@nestjs/common";
import {
  classSchoolParamsSchema,
  type StudentCheckInput,
  studentCheckInputSchema,
  studentCheckResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import { StudentIndexService } from "./student-index.service.js";

@Controller("api/v1/schools/:schoolId/students")
@SchoolScoped()
export class StudentIndexController {
  constructor(
    @Inject(StudentIndexService)
    private readonly service: StudentIndexService,
  ) {}

  @Post("check")
  @HttpCode(200)
  @RequirePermissions("school:student:create")
  @ApiZodResponse(
    200,
    successResponseSchema(studentCheckResultSchema),
    "学生证件号查重",
  )
  check(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("body", studentCheckInputSchema) input: StudentCheckInput,
  ) {
    return this.service.check(params.schoolId, input);
  }
}
