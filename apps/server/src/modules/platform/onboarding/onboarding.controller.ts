import { Controller, Get, Header, Inject, Patch, Post } from "@nestjs/common";
import {
  createOnboardingSchema,
  type OnboardingListQuery,
  type OnboardingStep,
  onboardingDraftSchema,
  onboardingListQuerySchema,
  onboardingListSchema,
  onboardingParamsSchema,
  onboardingStepSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../identity-context/index.js";
import { OnboardingService } from "./onboarding.service.js";
@Controller("api/v1/onboarding")
export class OnboardingController {
  constructor(
    @Inject(OnboardingService) private readonly service: OnboardingService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Post()
  @RequirePermissions("platform:onboarding:create")
  @Idempotent(
    "onboarding.create",
    (context) =>
      context.switchToHttp().getRequest<{ auth: { identityId?: string } }>()
        .auth?.identityId,
  )
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    201,
    successResponseSchema(onboardingDraftSchema),
    "创建本人学校开通草稿",
  )
  create(
    @ZodRequest("body", createOnboardingSchema) _input: Record<string, never>,
  ) {
    return this.service.create(this.actor(), this.cls.getId());
  }
  @Get()
  @RequirePermissions("platform:onboarding:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(onboardingListSchema),
    "查询本人学校开通草稿",
  )
  list(
    @ZodRequest("query", onboardingListQuerySchema) query: OnboardingListQuery,
  ) {
    return this.service.list(this.actor(), query);
  }
  @Get(":id")
  @RequirePermissions("platform:onboarding:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(onboardingDraftSchema),
    "恢复学校开通草稿",
  )
  detail(@ZodRequest("params", onboardingParamsSchema) params: { id: string }) {
    return this.service.detail(this.actor(), params.id);
  }
  @Patch(":id")
  @RequirePermissions("platform:onboarding:update")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(onboardingDraftSchema),
    "保存学校开通步骤",
  )
  save(
    @ZodRequest("params", onboardingParamsSchema) params: { id: string },
    @ZodRequest("body", onboardingStepSchema) input: OnboardingStep,
  ) {
    return this.service.save(this.actor(), params.id, input, this.cls.getId());
  }
  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
