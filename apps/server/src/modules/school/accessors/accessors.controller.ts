import { Controller, Get, Inject } from "@nestjs/common";
import {
  agentGrantSchoolParamsSchema,
  type SchoolAccessorsQuery,
  type SchoolAccessRecordsQuery,
  schoolAccessorListSchema,
  schoolAccessorsQuerySchema,
  schoolAccessRecordListSchema,
  schoolAccessRecordsQuerySchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { AccessorsService } from "./accessors.service.js";

@Controller("api/v1/schools/:schoolId/accessors")
@SchoolScoped()
export class AccessorsController {
  constructor(
    @Inject(AccessorsService) private readonly service: AccessorsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get()
  @RequirePermissions("school:accessor:view")
  @ApiZodResponse(
    200,
    successResponseSchema(schoolAccessorListSchema),
    "当前可访问本校的外部人员",
  )
  list(
    @ZodRequest("params", agentGrantSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", schoolAccessorsQuerySchema) q: SchoolAccessorsQuery,
  ) {
    return this.service.list(this.actor(), p.schoolId.toLowerCase(), q);
  }

  @Get("records")
  @RequirePermissions("school:accessor:view")
  @ApiZodResponse(
    200,
    successResponseSchema(schoolAccessRecordListSchema),
    "最近30天外部人员访问记录",
  )
  records(
    @ZodRequest("params", agentGrantSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", schoolAccessRecordsQuerySchema)
    q: SchoolAccessRecordsQuery,
  ) {
    return this.service.records(this.actor(), p.schoolId.toLowerCase(), q);
  }

  private actor(): IdentityContext {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
