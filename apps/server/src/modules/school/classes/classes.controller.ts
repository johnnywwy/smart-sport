import { Controller, Get, Inject } from "@nestjs/common";
import {
  administrativeClassListSchema,
  administrativeClassSchema,
  type ClassCalendarQuery,
  type ClassListQuery,
  classCalendarQuerySchema,
  classListQuerySchema,
  classParamsSchema,
  classSchoolParamsSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ClassesService } from "./classes.service.js";

@Controller("api/v1/schools/:schoolId/classes")
@SchoolScoped()
@RequirePermissions("school:class:view")
export class ClassesController {
  constructor(
    @Inject(ClassesService) private readonly service: ClassesService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get()
  @ApiZodResponse(
    200,
    successResponseSchema(administrativeClassListSchema),
    "行政班列表",
  )
  list(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classListQuerySchema) query: ClassListQuery,
  ) {
    return this.service.list(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }
  @Get(":id")
  @ApiZodResponse(
    200,
    successResponseSchema(administrativeClassSchema),
    "行政班详情",
  )
  read(
    @ZodRequest("params", classParamsSchema) params: {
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
}
