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
} from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type CreateSportTask,
  classCalendarQuerySchema,
  createSportTaskResultSchema,
  createSportTaskSchema,
  type DeleteSportTask,
  deleteSportTaskSchema,
  guardianTodayQuerySchema,
  guardianTodaySchema,
  sportDeliveryParamsSchema,
  sportItemsSchema,
  sportSubmissionListSchema,
  sportSubmissionQuerySchema,
  sportTaskClassOptionsSchema,
  sportTaskDetailSchema,
  sportTaskListQuerySchema,
  sportTaskListSchema,
  sportTaskParamsSchema,
  sportTaskSchoolParamsSchema,
  studentTodayTasksSchema,
  submitSportRecordResultSchema,
  submitSportRecordSchema,
  successResponseSchema,
  type UpdateSportTask,
  updateSportTaskResultSchema,
  updateSportTaskSchema,
  weekSportDaysSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import {
  RequireAnyPermissions,
  RequirePermissions,
} from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { SportsService } from "./sports.service.js";

/**
 * 运动任务接口（T-221）：布置与查看走 sport-task 权限闸门，学生提交走
 * submit 权限，家长只读走绑定关系。细粒度归属在服务层按任教/本人/绑定校验，
 * 非任教、跨校、不可见统一 404；无功能权限 403。
 */
@Controller("api/v1/schools/:schoolId/sports")
@SchoolScoped()
export class SportsController {
  constructor(
    @Inject(SportsService) private readonly service: SportsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get("items")
  @RequireAnyPermissions(
    "school:sport-task:view",
    "school:sport-task:create",
    "school:sport-task:submit",
  )
  @ApiZodResponse(200, successResponseSchema(sportItemsSchema), "运动项目字典")
  items(
    @ZodRequest("params", sportTaskSchoolParamsSchema) params: {
      schoolId: string;
    },
  ) {
    void params;
    return this.service.items(this.cls.get<IdentityContext>("identityContext"));
  }

  @Get("class-options")
  @RequirePermissions("school:sport-task:view")
  @ApiZodResponse(
    200,
    successResponseSchema(sportTaskClassOptionsSchema),
    "可布置的任教班级",
  )
  classOptions(
    @ZodRequest("params", sportTaskSchoolParamsSchema) params: {
      schoolId: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) query: ClassCalendarQuery,
  ) {
    return this.service.classOptions(params.schoolId, query, this.actor());
  }

  @Post("tasks")
  @RequirePermissions("school:sport-task:create")
  @Idempotent("school.sport-task.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(createSportTaskResultSchema),
    "布置运动任务",
  )
  create(
    @ZodRequest("params", sportTaskSchoolParamsSchema) params: {
      schoolId: string;
    },
    @ZodRequest("body", createSportTaskSchema) input: CreateSportTask,
    @Req() request: IncomingMessage,
  ) {
    return this.service.create(
      params.schoolId,
      input,
      this.actor(),
      this.metadata(request),
    );
  }

  @Get("tasks")
  @RequirePermissions("school:sport-task:view")
  @ApiZodResponse(
    200,
    successResponseSchema(sportTaskListSchema),
    "我的运动任务",
  )
  list(
    @ZodRequest("params", sportTaskSchoolParamsSchema) params: {
      schoolId: string;
    },
    @ZodRequest("query", sportTaskListQuerySchema) query: {
      page: number;
      pageSize: number;
      keyword?: string;
      status?: "active" | "closed";
      academicYearId?: string;
      semesterId?: string;
    },
  ) {
    return this.service.listMine(params.schoolId, query, this.actor());
  }

  @Get("tasks/:id")
  @RequirePermissions("school:sport-task:view")
  @ApiZodResponse(
    200,
    successResponseSchema(sportTaskDetailSchema),
    "运动任务详情",
  )
  detail(
    @ZodRequest("params", sportTaskParamsSchema) params: {
      schoolId: string;
      id: string;
    },
  ) {
    return this.service.detail(params.schoolId, params.id, this.actor());
  }

  @Patch("tasks/:id")
  @RequirePermissions("school:sport-task:update")
  @Idempotent("school.sport-task.update", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(updateSportTaskResultSchema),
    "修改运动任务",
  )
  update(
    @ZodRequest("params", sportTaskParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", updateSportTaskSchema) input: UpdateSportTask,
    @Req() request: IncomingMessage,
  ) {
    return this.service.update(
      params.schoolId,
      params.id,
      input,
      this.actor(),
      this.metadata(request),
    );
  }

  @Delete("tasks/:id")
  @RequirePermissions("school:sport-task:delete")
  @ApiZodResponse(
    200,
    successResponseSchema(updateSportTaskResultSchema),
    "删除运动任务",
  )
  remove(
    @ZodRequest("params", sportTaskParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", deleteSportTaskSchema) input: DeleteSportTask,
    @Req() request: IncomingMessage,
  ) {
    return this.service.remove(
      params.schoolId,
      params.id,
      input.version,
      this.actor(),
      this.metadata(request),
    );
  }

  @Get("today")
  @RequireAnyPermissions("school:sport-task:view", "school:sport-task:submit")
  @ApiZodResponse(
    200,
    successResponseSchema(studentTodayTasksSchema),
    "学生今日任务",
  )
  today(
    @ZodRequest("params", sportTaskSchoolParamsSchema) params: {
      schoolId: string;
    },
  ) {
    return this.service.studentToday(params.schoolId, this.actor());
  }

  @Post("deliveries/:deliveryId/submit")
  @HttpCode(201)
  @RequirePermissions("school:sport-task:submit")
  @Idempotent("school.sport-task.submit", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; deliveryId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.deliveryId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(submitSportRecordResultSchema),
    "提交运动打卡",
  )
  submit(
    @ZodRequest("params", sportDeliveryParamsSchema) params: {
      schoolId: string;
      deliveryId: string;
    },
    @ZodRequest("body", submitSportRecordSchema) input: {
      value: number;
      idempotencyKey?: string;
    },
    @Req() request: IncomingMessage,
  ) {
    const headerKey = request.headers["idempotency-key"];
    const key =
      (typeof headerKey === "string" && headerKey
        ? headerKey
        : input.idempotencyKey) ?? "";
    return this.service.submit(
      params.schoolId,
      params.deliveryId,
      input.value,
      key,
      this.actor(),
      this.metadata(request),
    );
  }

  @Get("records")
  @RequireAnyPermissions("school:sport-task:view", "school:sport-task:submit")
  @ApiZodResponse(
    200,
    successResponseSchema(sportSubmissionListSchema),
    "我的运动记录",
  )
  records(
    @ZodRequest("params", sportTaskSchoolParamsSchema) params: {
      schoolId: string;
    },
    @ZodRequest("query", sportSubmissionQuerySchema) query: {
      page: number;
      pageSize: number;
    },
  ) {
    return this.service.studentRecords(
      params.schoolId,
      query.page,
      query.pageSize,
      this.actor(),
    );
  }

  @Get("week-days")
  @RequireAnyPermissions("school:sport-task:view", "school:sport-task:submit")
  @ApiZodResponse(
    200,
    successResponseSchema(weekSportDaysSchema),
    "本周运动天数",
  )
  weekDays(
    @ZodRequest("params", sportTaskSchoolParamsSchema) params: {
      schoolId: string;
    },
  ) {
    return this.service.weekDays(params.schoolId, this.actor());
  }

  @Get("guardian/today")
  @RequirePermissions("school:sport-task:view")
  @ApiZodResponse(
    200,
    successResponseSchema(guardianTodaySchema),
    "家长今日情况",
  )
  guardianToday(
    @ZodRequest("params", sportTaskSchoolParamsSchema) params: {
      schoolId: string;
    },
    @ZodRequest("query", guardianTodayQuerySchema) query: {
      studentIndexId: string;
    },
  ) {
    return this.service.guardianToday(
      params.schoolId,
      query.studentIndexId,
      this.actor(),
    );
  }

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }

  private metadata(request: IncomingMessage) {
    return {
      traceId: this.cls.getId(),
      ip: request.socket.remoteAddress ?? "unknown",
      userAgent: request.headers["user-agent"] ?? "",
    };
  }
}
