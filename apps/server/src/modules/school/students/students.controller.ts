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
  UseGuards,
} from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type CreateStudent,
  classCalendarQuerySchema,
  classSchoolParamsSchema,
  createStudentSchema,
  type DeleteStudent,
  deleteStudentSchema,
  type GenerateStudentAccountsRequest,
  generateStudentAccountsResultSchema,
  generateStudentAccountsSchema,
  type ResetStudentPasswordRequest,
  type RestoreStudent,
  resetStudentPasswordResultSchema,
  resetStudentPasswordSchema,
  restoreStudentSchema,
  type StudentListQuery,
  studentCapabilitiesSchema,
  studentListQuerySchema,
  studentListSchema,
  studentMutationResultSchema,
  studentParamsSchema,
  studentSchema,
  studentSensitiveSchema,
  successResponseSchema,
  type UpdateStudent,
  updateStudentSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { StudentAccountService } from "./student-account.service.js";
import { StudentMutationsService } from "./student-mutations.service.js";
import { StudentWriteGuard } from "./student-write.guard.js";
import { StudentsService } from "./students.service.js";

@Controller("api/v1/schools/:schoolId/students")
@SchoolScoped()
export class StudentsController {
  constructor(
    @Inject(StudentsService) private readonly service: StudentsService,
    @Inject(StudentMutationsService)
    private readonly mutations: StudentMutationsService,
    @Inject(StudentAccountService)
    private readonly accounts: StudentAccountService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get("options")
  @RequirePermissions("school:student:view")
  @ApiZodResponse(
    200,
    successResponseSchema(studentCapabilitiesSchema),
    "学生操作能力与证件类型",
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

  @Get()
  @RequirePermissions("school:student:view")
  @ApiZodResponse(200, successResponseSchema(studentListSchema), "学生列表")
  list(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", studentListQuerySchema) query: StudentListQuery,
  ) {
    return this.service.list(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }

  @Get(":id/sensitive")
  @RequirePermissions("school:student:sensitive")
  @ApiZodResponse(
    200,
    successResponseSchema(studentSensitiveSchema),
    "查看学生明文证件号",
  )
  readSensitive(
    @ZodRequest("params", studentParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) query: ClassCalendarQuery,
    @Req() request: IncomingMessage,
  ) {
    return this.service.readSensitive(
      params.schoolId,
      params.id,
      query,
      this.cls.get<IdentityContext>("identityContext"),
      {
        traceId: this.cls.getId(),
        ip: request.socket.remoteAddress ?? "unknown",
        userAgent: request.headers["user-agent"] ?? "",
      },
    );
  }

  @Get(":id")
  @RequirePermissions("school:student:view")
  @ApiZodResponse(200, successResponseSchema(studentSchema), "学生详情")
  read(
    @ZodRequest("params", studentParamsSchema) params: {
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

  @Post("accounts/generate")
  @HttpCode(200)
  @RequirePermissions("school:student:reset-password")
  @Idempotent("school.student.account.generate", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(generateStudentAccountsResultSchema),
    "批量生成学生登录账号",
  )
  generateAccounts(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", generateStudentAccountsSchema)
    input: GenerateStudentAccountsRequest,
    @Req() request: IncomingMessage,
  ) {
    return this.accounts.generateAccounts(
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

  @Post(":id/reset-password")
  @HttpCode(200)
  @RequirePermissions("school:student:reset-password")
  @Idempotent("school.student.password.reset", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(resetStudentPasswordResultSchema),
    "重置学生登录密码",
  )
  resetPassword(
    @ZodRequest("params", studentParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", resetStudentPasswordSchema)
    input: ResetStudentPasswordRequest,
    @Req() request: IncomingMessage,
  ) {
    return this.accounts.resetPassword(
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

  @Post()
  @RequirePermissions("school:student:create")
  @UseGuards(StudentWriteGuard)
  @Idempotent("school.student.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(studentMutationResultSchema),
    "新建学生",
  )
  create(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", createStudentSchema) input: CreateStudent,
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
  @RequirePermissions("school:student:update")
  @UseGuards(StudentWriteGuard)
  @Idempotent("school.student.update", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(studentMutationResultSchema),
    "修改学生",
  )
  update(
    @ZodRequest("params", studentParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", updateStudentSchema) input: UpdateStudent,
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
  @RequirePermissions("school:student:delete")
  @UseGuards(StudentWriteGuard)
  @ApiZodResponse(
    200,
    successResponseSchema(studentMutationResultSchema),
    "删除学生",
  )
  delete(
    @ZodRequest("params", studentParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", deleteStudentSchema) input: DeleteStudent,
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
  @RequirePermissions("school:student:delete")
  @UseGuards(StudentWriteGuard)
  @ApiZodResponse(
    200,
    successResponseSchema(studentMutationResultSchema),
    "恢复学生",
  )
  restore(
    @ZodRequest("params", studentParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", restoreStudentSchema) input: RestoreStudent,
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
}
