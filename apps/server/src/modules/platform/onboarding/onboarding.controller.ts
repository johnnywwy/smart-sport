import {
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  completeOnboardingSchema,
  createOnboardingSchema,
  type OnboardingAdministrator,
  type OnboardingListQuery,
  type OnboardingStep,
  onboardingAdministratorResultSchema,
  onboardingAdministratorSchema,
  onboardingDraftSchema,
  onboardingListQuerySchema,
  onboardingListSchema,
  onboardingOptionsSchema,
  onboardingParamsSchema,
  onboardingStepSchema,
  submitOnboardingSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../identity-context/index.js";
import { OnboardingService } from "./onboarding.service.js";
import { OnboardingAdministratorService } from "./onboarding-administrator.service.js";
import { OnboardingCompletionService } from "./onboarding-completion.service.js";
import { OnboardingResourceGuard } from "./onboarding-resource.guard.js";
import { OnboardingSubmissionService } from "./onboarding-submission.service.js";
@Controller("api/v1/onboarding")
export class OnboardingController {
  constructor(
    @Inject(OnboardingAdministratorService)
    private readonly administrators: OnboardingAdministratorService,
    @Inject(OnboardingCompletionService)
    private readonly completion: OnboardingCompletionService,
    @Inject(OnboardingService) private readonly service: OnboardingService,
    @Inject(OnboardingSubmissionService)
    private readonly submission: OnboardingSubmissionService,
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
  @Get("options")
  @RequirePermissions("platform:onboarding:view")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(onboardingOptionsSchema),
    "学校开通操作能力与本公司负责身份",
  )
  options() {
    return this.service.options(this.actor());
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
  @Post(":id/submit")
  @HttpCode(200)
  @RequirePermissions("platform:onboarding:create")
  @UseGuards(OnboardingResourceGuard)
  @Idempotent("onboarding.submit", (context) => {
    const request = context
      .switchToHttp()
      .getRequest<{ auth: { identityId?: string }; params: { id: string } }>();
    return request.auth.identityId
      ? `${request.auth.identityId}:${request.params.id.toLowerCase()}`
      : undefined;
  })
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(onboardingDraftSchema),
    "提交学校开通并可靠创建后台任务",
  )
  submit(
    @ZodRequest("params", onboardingParamsSchema) params: { id: string },
    @ZodRequest("body", submitOnboardingSchema) input: { version: number },
  ) {
    return this.submission.submit(
      this.actor(),
      params.id,
      input.version,
      this.cls.getId(),
    );
  }
  @Post(":id/retry")
  @HttpCode(200)
  @RequirePermissions("platform:onboarding:update")
  @UseGuards(OnboardingResourceGuard)
  @Idempotent("onboarding.retry", (context) => {
    const request = context
      .switchToHttp()
      .getRequest<{ auth: { identityId?: string }; params: { id: string } }>();
    return request.auth.identityId
      ? `${request.auth.identityId}:${request.params.id.toLowerCase()}`
      : undefined;
  })
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(onboardingDraftSchema),
    "单独重试学校库开通，保留原学校和服务期",
  )
  retry(
    @ZodRequest("params", onboardingParamsSchema) params: { id: string },
    @ZodRequest("body", submitOnboardingSchema) input: { version: number },
  ) {
    return this.submission.submit(
      this.actor(),
      params.id,
      input.version,
      this.cls.getId(),
      true,
    );
  }
  @Post(":id/administrator")
  @HttpCode(200)
  @RequirePermissions("platform:onboarding:create")
  @UseGuards(OnboardingResourceGuard)
  @Idempotent("onboarding.administrator", (context) => {
    const request = context
      .switchToHttp()
      .getRequest<{ auth: { identityId?: string }; params: { id: string } }>();
    return request.auth.identityId
      ? `${request.auth.identityId}:${request.params.id.toLowerCase()}`
      : undefined;
  })
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(onboardingAdministratorResultSchema),
    "创建学校首个管理员或追加已有账号身份",
  )
  administrator(
    @ZodRequest("params", onboardingParamsSchema) params: { id: string },
    @ZodRequest("body", onboardingAdministratorSchema)
    input: OnboardingAdministrator,
  ) {
    return this.administrators.create(
      this.actor(),
      params.id,
      input,
      this.cls.getId(),
    );
  }
  @Post(":id/complete")
  @HttpCode(200)
  @RequirePermissions("platform:onboarding:create")
  @UseGuards(OnboardingResourceGuard)
  @Idempotent("onboarding.complete", (context) => {
    const request = context
      .switchToHttp()
      .getRequest<{ auth: { identityId?: string }; params: { id: string } }>();
    return request.auth.identityId
      ? `${request.auth.identityId}:${request.params.id.toLowerCase()}`
      : undefined;
  })
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(onboardingDraftSchema),
    "完成学校开通向导并记录开通完成",
  )
  complete(
    @ZodRequest("params", onboardingParamsSchema) params: { id: string },
    @ZodRequest("body", completeOnboardingSchema) input: { version: number },
  ) {
    return this.completion.complete(
      this.actor(),
      params.id,
      input.version,
      this.cls.getId(),
    );
  }
  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
}
