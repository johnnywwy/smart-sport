import {
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
} from "@nestjs/common";
import {
  academicParamsSchema,
  classSchoolParamsSchema,
  type RolloverPreviewInput,
  type RolloverRun,
  type RolloverUndo,
  rolloverInitiateSchema,
  rolloverPreviewInputSchema,
  rolloverPreviewSchema,
  rolloverRunSchema,
  rolloverSchema,
  rolloverUndoSchema,
  rolloverViewSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { RolloverService } from "./rollover.service.js";

@Controller("api/v1/academic-years")
export class RolloverAdminController {
  constructor(
    @Inject(RolloverService) private readonly service: RolloverService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Post(":id/rollover")
  @HttpCode(202)
  @RequirePermissions("system:academic:update")
  @Idempotent(
    "academic.rollover.initiate",
    (context) =>
      context.switchToHttp().getRequest<{ auth: { identityId: string } }>().auth
        .identityId,
  )
  @ApiZodResponse(
    202,
    successResponseSchema(rolloverInitiateSchema),
    "为全部学校发起学年切换",
  )
  initiate(@ZodRequest("params", academicParamsSchema) params: { id: string }) {
    return this.service.initiate(this.actor(), params.id);
  }

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}

@Controller("api/v1/schools/:schoolId/rollover")
@SchoolScoped()
export class RolloverController {
  constructor(
    @Inject(RolloverService) private readonly service: RolloverService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get()
  @RequirePermissions("school:rollover:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(rolloverViewSchema),
    "学年切换状态与预检查",
  )
  view(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
  ) {
    return this.service.view(this.actor(), params.schoolId);
  }

  @Post("preview")
  @HttpCode(200)
  @RequirePermissions("school:rollover:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(rolloverPreviewSchema),
    "学年切换预览",
  )
  preview(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("body", rolloverPreviewInputSchema) input: RolloverPreviewInput,
  ) {
    return this.service.preview(this.actor(), params.schoolId, input);
  }

  @Post("run")
  @HttpCode(202)
  @RequirePermissions("school:rollover:update")
  @Idempotent("school.rollover.run", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(202, successResponseSchema(rolloverSchema), "执行学年切换")
  run(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("body", rolloverRunSchema) input: RolloverRun,
  ) {
    return this.service.run(this.actor(), params.schoolId, input);
  }

  @Post("undo")
  @HttpCode(202)
  @RequirePermissions("school:rollover:update")
  @Idempotent("school.rollover.undo", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(202, successResponseSchema(rolloverSchema), "撤回学年切换")
  undo(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("body", rolloverUndoSchema) input: RolloverUndo,
  ) {
    return this.service.undo(this.actor(), params.schoolId, input);
  }

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
