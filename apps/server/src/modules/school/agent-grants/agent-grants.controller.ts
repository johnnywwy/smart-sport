import { Controller, Get, Header, Inject, Patch, Post } from "@nestjs/common";
import {
  type AgentGrantListQuery,
  agentGrantListQuerySchema,
  agentGrantListSchema,
  agentGrantMutationResultSchema,
  agentGrantOptionsSchema,
  agentGrantParamsSchema,
  agentGrantSchoolParamsSchema,
  type CreateAgentGrant,
  createAgentGrantSchema,
  type RevokeAgentGrant,
  revokeAgentGrantSchema,
  successResponseSchema,
  type UpdateAgentGrant,
  updateAgentGrantSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { AgentGrantsService } from "./agent-grants.service.js";

@Controller("api/v1/schools/:schoolId/agent-grants")
@SchoolScoped()
export class AgentGrantsController {
  constructor(
    @Inject(AgentGrantsService) private readonly service: AgentGrantsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  @Get()
  @RequirePermissions("school:agent-grant:view")
  @ApiZodResponse(
    200,
    successResponseSchema(agentGrantListSchema),
    "代理商授权列表",
  )
  list(
    @ZodRequest("params", agentGrantSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", agentGrantListQuerySchema) q: AgentGrantListQuery,
  ) {
    return this.service.list(this.actor(), p.schoolId.toLowerCase(), q);
  }

  @Get("options")
  @RequirePermissions("school:agent-grant:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(agentGrantOptionsSchema),
    "可授权代理商与到期日上限",
  )
  options(
    @ZodRequest("params", agentGrantSchoolParamsSchema) p: { schoolId: string },
  ) {
    return this.service.options(this.actor(), p.schoolId.toLowerCase());
  }

  @Post()
  @RequirePermissions("school:agent-grant:create")
  @Idempotent("school.agent-grant.create", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(agentGrantMutationResultSchema),
    "代理商授权结果",
  )
  create(
    @ZodRequest("params", agentGrantSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("body", createAgentGrantSchema) input: CreateAgentGrant,
  ) {
    return this.service.create(this.actor(), p.schoolId.toLowerCase(), input);
  }

  @Patch(":id")
  @RequirePermissions("school:agent-grant:update")
  @Idempotent("school.agent-grant.update", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    200,
    successResponseSchema(agentGrantMutationResultSchema),
    "代理商授权结果",
  )
  update(
    @ZodRequest("params", agentGrantParamsSchema) p: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", updateAgentGrantSchema) input: UpdateAgentGrant,
  ) {
    return this.service.update(
      this.actor(),
      p.schoolId.toLowerCase(),
      p.id.toLowerCase(),
      input,
    );
  }

  @Post(":id/revoke")
  @RequirePermissions("school:agent-grant:delete")
  @Idempotent("school.agent-grant.revoke", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string; id: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}:${request.params.id.toLowerCase()}`;
  })
  @ApiZodResponse(
    201,
    successResponseSchema(agentGrantMutationResultSchema),
    "代理商授权结果",
  )
  revoke(
    @ZodRequest("params", agentGrantParamsSchema) p: {
      schoolId: string;
      id: string;
    },
    @ZodRequest("body", revokeAgentGrantSchema) input: RevokeAgentGrant,
  ) {
    return this.service.revoke(
      this.actor(),
      p.schoolId.toLowerCase(),
      p.id.toLowerCase(),
      input,
    );
  }

  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
