import type { IncomingMessage } from "node:http";
import { Controller, Get, Inject, Patch, Post, Req } from "@nestjs/common";
import {
  type CreateScoreRecord,
  type CreateScoreStandard,
  createScoreRecordSchema,
  createScoreStandardSchema,
  guardianScoreQuerySchema,
  guardianScoreSchema,
  type PublishScoreRecord,
  publishScoreRecordSchema,
  scoreItemsSchema,
  scoreMutationResultSchema,
  scoreParamsSchema,
  scoreRecordListQuerySchema,
  scoreRecordListSchema,
  scoreRecordParamsSchema,
  scoreStandardSchema,
  scoreStandardsSchema,
  studentScoreQuerySchema,
  studentScoreSummarySchema,
  successResponseSchema,
  type UpdateScoreRecord,
  type UpdateScoreStandard,
  updateScoreRecordSchema,
  updateScoreStandardSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ScoresService } from "./scores.service.js";

/**
 * 成绩接口（T-225，spec 19）：教师录入/发布走任教关系校验，
 * 学生/家长只看已发布汇总。无功能权限 403，非任教/不可见 404。
 */
@Controller("api/v1/schools/:schoolId/scores")
@SchoolScoped()
export class ScoresController {
  constructor(
    @Inject(ScoresService) private readonly service: ScoresService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get("items")
  @RequirePermissions("school:score:view")
  @ApiZodResponse(200, successResponseSchema(scoreItemsSchema), "体测项目")
  items(@ZodRequest("params", scoreParamsSchema) params: { schoolId: string }) {
    return this.service.items(params.schoolId, this.actor());
  }

  @Get("standards")
  @RequirePermissions("school:score:view")
  @ApiZodResponse(200, successResponseSchema(scoreStandardsSchema), "评分标准")
  standards(
    @ZodRequest("params", scoreParamsSchema) params: { schoolId: string },
  ) {
    return this.service.standards(params.schoolId, this.actor());
  }

  @Post("standards")
  @RequirePermissions("school:score:create")
  @Idempotent("school.score-standard.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(scoreStandardSchema),
    "新建评分标准",
  )
  createStandard(
    @ZodRequest("params", scoreParamsSchema) params: { schoolId: string },
    @ZodRequest("body", createScoreStandardSchema) input: CreateScoreStandard,
    @Req() request: IncomingMessage,
  ) {
    return this.service.createStandard(
      params.schoolId,
      input,
      this.actor(),
      this.metadata(request),
    );
  }

  @Patch("standards/:id")
  @RequirePermissions("school:score:update")
  @Idempotent("school.score-standard.update", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(scoreStandardSchema),
    "修改评分标准",
  )
  updateStandard(
    @ZodRequest("params", scoreRecordParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", updateScoreStandardSchema) input: UpdateScoreStandard,
    @Req() request: IncomingMessage,
  ) {
    return this.service.updateStandard(
      params.schoolId,
      params.id,
      input,
      this.actor(),
      this.metadata(request),
    );
  }

  @Get("records")
  @RequirePermissions("school:score:view")
  @ApiZodResponse(
    200,
    successResponseSchema(scoreRecordListSchema),
    "班级成绩表",
  )
  records(
    @ZodRequest("params", scoreParamsSchema) params: { schoolId: string },
    @ZodRequest("query", scoreRecordListQuerySchema) query: {
      page: number;
      pageSize: number;
      keyword?: string;
      academicYearId: string;
      semesterId?: string;
      classKind?: "admin" | "teaching";
      classId?: string;
      sportItemCode?: string;
      published?: "true" | "false";
    },
  ) {
    return this.service.listRecords(params.schoolId, query, this.actor());
  }

  @Post("records")
  @RequirePermissions("school:score:create")
  @Idempotent("school.score-record.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(scoreMutationResultSchema),
    "录入成绩",
  )
  createRecord(
    @ZodRequest("params", scoreParamsSchema) params: { schoolId: string },
    @ZodRequest("body", createScoreRecordSchema) input: CreateScoreRecord,
    @Req() request: IncomingMessage,
  ) {
    return this.service.createRecord(
      params.schoolId,
      input,
      this.actor(),
      this.metadata(request),
    );
  }

  @Patch("records/:id")
  @RequirePermissions("school:score:update")
  @Idempotent("school.score-record.update", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(scoreMutationResultSchema),
    "修改成绩",
  )
  updateRecord(
    @ZodRequest("params", scoreRecordParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", updateScoreRecordSchema) input: UpdateScoreRecord,
    @Req() request: IncomingMessage,
  ) {
    return this.service.updateRecord(
      params.schoolId,
      params.id,
      input,
      this.actor(),
      this.metadata(request),
    );
  }

  @Post("records/:id/publish")
  @RequirePermissions("school:score:publish")
  @Idempotent("school.score-record.publish", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(scoreMutationResultSchema),
    "发布或撤回成绩",
  )
  publishRecord(
    @ZodRequest("params", scoreRecordParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", publishScoreRecordSchema) input: PublishScoreRecord,
    @Req() request: IncomingMessage,
  ) {
    return this.service.publishRecord(
      params.schoolId,
      params.id,
      input,
      this.actor(),
      this.metadata(request),
    );
  }

  @Get("mine")
  @RequirePermissions("school:score:view")
  @ApiZodResponse(
    200,
    successResponseSchema(studentScoreSummarySchema),
    "我的成绩汇总",
  )
  mine(
    @ZodRequest("params", scoreParamsSchema) params: { schoolId: string },
    @ZodRequest("query", studentScoreQuerySchema) query: {
      academicYearId: string;
    },
  ) {
    return this.service.mySummary(
      params.schoolId,
      query.academicYearId,
      this.actor(),
    );
  }

  @Get("guardian")
  @RequirePermissions("school:score:view")
  @ApiZodResponse(
    200,
    successResponseSchema(guardianScoreSchema),
    "家长看孩子成绩",
  )
  guardian(
    @ZodRequest("params", scoreParamsSchema) params: { schoolId: string },
    @ZodRequest("query", guardianScoreQuerySchema) query: {
      studentIndexId: string;
      academicYearId: string;
    },
  ) {
    return this.service.guardianSummary(
      params.schoolId,
      query.studentIndexId,
      query.academicYearId,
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
