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
  administrativeClassListSchema,
  administrativeClassSchema,
  type ClassCalendarQuery,
  type ClassOptionsQuery,
  type ClassWorkspaceListQuery,
  type CreateClass,
  classCalendarQuerySchema,
  classMutationResultSchema,
  classOptionsQuerySchema,
  classOptionsSchema,
  classParamsSchema,
  classSchoolParamsSchema,
  classWorkspaceListQuerySchema,
  classWorkspaceOptionsSchema,
  createClassSchema,
  type DeleteClass,
  deleteClassSchema,
  type RestoreClass,
  restoreClassSchema,
  successResponseSchema,
  type UpdateClass,
  updateClassSchema,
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
import { ClassMutationsService } from "./class-mutations.service.js";
import { ClassOptionsService } from "./class-options.service.js";
import { ClassWriteGuard } from "./class-write.guard.js";
import { ClassesService } from "./classes.service.js";

@Controller("api/v1/schools/:schoolId/classes")
@SchoolScoped()
export class ClassesController {
  constructor(
    @Inject(ClassesService) private readonly service: ClassesService,
    @Inject(ClsService) private readonly cls: ClsService,
    @Inject(ClassOptionsService)
    private readonly candidates: ClassOptionsService,
    @Inject(ClassMutationsService)
    private readonly mutations: ClassMutationsService,
  ) {}
  @Get()
  @RequirePermissions("school:class:view")
  @ApiZodResponse(
    200,
    successResponseSchema(administrativeClassListSchema),
    "行政班列表",
  )
  list(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classWorkspaceListQuerySchema)
    query: ClassWorkspaceListQuery,
  ) {
    return this.service.list(
      params.schoolId,
      query,
      this.cls.get<IdentityContext>("identityContext"),
    );
  }
  @Get("options")
  @RequireAnyPermissions("school:class:view", "school:class:create")
  @ApiZodResponse(
    200,
    successResponseSchema(classOptionsSchema),
    "行政班年级候选",
  )
  options(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classOptionsQuerySchema) query: ClassOptionsQuery,
  ) {
    return this.candidates.options(params.schoolId, query, this.actor());
  }
  @Get("workspace-options")
  @RequireAnyPermissions("school:class:view", "school:class:create")
  @ApiZodResponse(
    200,
    successResponseSchema(classWorkspaceOptionsSchema),
    "行政班年级与院系候选",
  )
  workspaceOptions(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classOptionsQuerySchema) query: ClassOptionsQuery,
  ) {
    return this.candidates.workspaceOptions(
      params.schoolId,
      query,
      this.actor(),
    );
  }
  @Get(":id")
  @RequirePermissions("school:class:view")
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
  @Post()
  @RequirePermissions("school:class:create")
  @UseGuards(ClassWriteGuard)
  @Idempotent("school.class.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(classMutationResultSchema),
    "新增行政班",
  )
  create(
    @ZodRequest("params", classSchoolParamsSchema) params: { schoolId: string },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", createClassSchema) input: CreateClass,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.create(
      params.schoolId,
      calendar,
      input,
      this.actor(),
      this.metadata(request),
    );
  }
  @Patch(":id")
  @RequirePermissions("school:class:update")
  @UseGuards(ClassWriteGuard)
  @Idempotent("school.class.update", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(classMutationResultSchema),
    "修改行政班",
  )
  update(
    @ZodRequest("params", classParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", updateClassSchema) input: UpdateClass,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.update(
      params.schoolId,
      params.id,
      calendar,
      input,
      this.actor(),
      this.metadata(request),
    );
  }
  @Delete(":id")
  @RequirePermissions("school:class:delete")
  @UseGuards(ClassWriteGuard)
  @ApiZodResponse(
    200,
    successResponseSchema(classMutationResultSchema),
    "删除行政班",
  )
  delete(
    @ZodRequest("params", classParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", deleteClassSchema) input: DeleteClass,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.delete(
      params.schoolId,
      params.id,
      calendar,
      input,
      this.actor(),
      this.metadata(request),
    );
  }
  @Post(":id/restore")
  @HttpCode(200)
  @RequirePermissions("school:class:delete")
  @UseGuards(ClassWriteGuard)
  @Idempotent("school.class.restore", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(classMutationResultSchema),
    "恢复行政班",
  )
  restore(
    @ZodRequest("params", classParamsSchema) params: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("query", classCalendarQuerySchema) calendar: ClassCalendarQuery,
    @ZodRequest("body", restoreClassSchema) input: RestoreClass,
    @Req() request: IncomingMessage,
  ) {
    return this.mutations.restore(
      params.schoolId,
      params.id,
      calendar,
      input,
      this.actor(),
      this.metadata(request),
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
