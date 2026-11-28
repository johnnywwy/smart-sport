import { Controller, Get, Inject, Post } from "@nestjs/common";
import {
  classSchoolParamsSchema,
  type ImportConfirm,
  importConfirmSchema,
  importFeatureSchema,
  importMutationResultSchema,
  importPreviewQuerySchema,
  importPreviewSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequireAnyPermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ImportsService } from "./imports.service.js";

@Controller("api/v1/schools/:schoolId/imports")
@SchoolScoped({ kind: "own-file" })
export class ImportsController {
  constructor(
    @Inject(ImportsService) private readonly service: ImportsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get("preview")
  @RequireAnyPermissions(
    "school:class:import",
    "school:student:import",
    "school:teacher:import",
    "school:teaching-class:import",
  )
  @ApiZodResponse(
    200,
    successResponseSchema(importPreviewSchema),
    "预览Excel导入内容",
  )
  preview(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", importPreviewQuerySchema) query: {
      feature: "class" | "student" | "teacher" | "teaching-class";
      fileId: string;
    },
  ) {
    return this.service.preview(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
      importFeatureSchema.parse(query.feature),
      query.fileId,
    );
  }

  @Post("confirm")
  @RequireAnyPermissions(
    "school:class:import",
    "school:student:import",
    "school:teacher:import",
    "school:teaching-class:import",
  )
  @Idempotent("school.import.confirm", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
      body?: { fileId?: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.body?.fileId ?? ""}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(importMutationResultSchema),
    "确认Excel导入批次",
  )
  confirm(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("body", importConfirmSchema) input: ImportConfirm,
  ) {
    return this.service.confirm(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
      input,
    );
  }
}
