import { Controller, Get, Inject, Post } from "@nestjs/common";
import {
  classParamsSchema,
  classSchoolParamsSchema,
  type ImportCapabilitiesQuery,
  type ImportConfirm,
  type ImportUndo,
  importBatchSchema,
  importCapabilitiesQuerySchema,
  importCapabilitiesSchema,
  importConfirmSchema,
  importFeatureSchema,
  importMutationResultSchema,
  importPreviewQuerySchema,
  importPreviewSchema,
  importUndoSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequireAnyPermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ImportsService } from "./imports.service.js";
import { ImportsUndoService } from "./imports-undo.service.js";

@Controller("api/v1/schools/:schoolId/imports")
@SchoolScoped({ kind: "own-file" })
export class ImportsController {
  constructor(
    @Inject(ImportsService) private readonly service: ImportsService,
    @Inject(ImportsUndoService)
    private readonly undoService: ImportsUndoService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get("options")
  @RequireAnyPermissions(
    "school:class:import",
    "school:student:import",
    "school:teacher:import",
    "school:teaching-class:import",
    "school:college:import",
    "school:score:import",
  )
  @ApiZodResponse(
    200,
    successResponseSchema(importCapabilitiesSchema),
    "导入操作能力",
  )
  capabilities(
    @ZodRequest("query", importCapabilitiesQuerySchema)
    query: ImportCapabilitiesQuery,
  ) {
    return this.service.capabilities(
      this.cls.get<IdentityContext>("identityContext"),
      query.feature,
    );
  }

  @Get("preview")
  @RequireAnyPermissions(
    "school:class:import",
    "school:student:import",
    "school:teacher:import",
    "school:teaching-class:import",
    "school:college:import",
    "school:score:import",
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

  @Get(":id")
  @RequireAnyPermissions(
    "school:class:import",
    "school:student:import",
    "school:teacher:import",
    "school:teaching-class:import",
    "school:college:import",
    "school:score:import",
  )
  @ApiZodResponse(200, successResponseSchema(importBatchSchema), "导入批次详情")
  detail(
    @ZodRequest("params", classParamsSchema) params: {
      schoolId: string;
      id: string;
    },
  ) {
    return this.service.detail(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
      params.id,
    );
  }

  @Post("confirm")
  @RequireAnyPermissions(
    "school:class:import",
    "school:student:import",
    "school:teacher:import",
    "school:teaching-class:import",
    "school:college:import",
    "school:score:import",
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

  @Post(":id/undo")
  @RequireAnyPermissions(
    "school:class:import",
    "school:student:import",
    "school:teacher:import",
    "school:teaching-class:import",
    "school:college:import",
    "school:score:import",
  )
  @Idempotent("school.import.undo", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(importBatchSchema),
    "发起导入批次撤销（异步执行）",
  )
  undo(
    @ZodRequest("params", classParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", importUndoSchema) input: ImportUndo,
  ) {
    return this.undoService.request(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
      params.id,
      input,
    );
  }
}
