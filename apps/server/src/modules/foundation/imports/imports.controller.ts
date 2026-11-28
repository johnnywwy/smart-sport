import { Controller, Get, Inject } from "@nestjs/common";
import {
  classSchoolParamsSchema,
  importFeatureSchema,
  importPreviewQuerySchema,
  importPreviewSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequireAnyPermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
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
}
