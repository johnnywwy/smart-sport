import { Controller, Get, Inject, Post } from "@nestjs/common";
import {
  classSchoolParamsSchema,
  type ExportOptions,
  type ExportOptionsQuery,
  type ExportRequest,
  type ExportResult,
  exportOptionsQuerySchema,
  exportOptionsSchema,
  exportRequestSchema,
  exportResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequireAnyPermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ExportsService } from "./exports.service.js";

@Controller("api/v1/schools/:schoolId/exports")
@SchoolScoped({ kind: "own-file" })
export class ExportsController {
  constructor(
    @Inject(ExportsService) private readonly service: ExportsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get("options")
  @RequireAnyPermissions(
    "school:class:export",
    "school:student:export",
    "school:teacher:export",
    "school:teaching-class:export",
    "school:college:export",
    "school:score:export",
    "rope:competition:publish",
  )
  @ApiZodResponse(
    200,
    successResponseSchema(exportOptionsSchema),
    "导出操作能力",
  )
  options(
    @ZodRequest("query", exportOptionsQuerySchema)
    query: ExportOptionsQuery,
  ): ExportOptions {
    return this.service.options(
      this.cls.get<IdentityContext>("identityContext"),
      query.feature,
    );
  }

  @Post()
  @RequireAnyPermissions(
    "school:class:export",
    "school:student:export",
    "school:teacher:export",
    "school:teaching-class:export",
    "school:college:export",
    "rope:competition:publish",
    "school:score:export",
  )
  @Idempotent("school.export.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
      body?: { feature?: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.body?.feature ?? ""}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(exportResultSchema),
    "按当前筛选条件导出列表",
  )
  create(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("body", exportRequestSchema) input: ExportRequest,
  ): Promise<ExportResult> {
    return this.service.create(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
      input,
    );
  }
}
