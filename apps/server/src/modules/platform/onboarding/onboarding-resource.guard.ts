import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { idSchema } from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { ApiException } from "../../../api-response.js";
import type { IdentityContext } from "../identity-context/index.js";
import { OnboardingService } from "./onboarding.service.js";

@Injectable()
export class OnboardingResourceGuard implements CanActivate {
  constructor(
    @Inject(OnboardingService) private readonly service: OnboardingService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const request = context
      .switchToHttp()
      .getRequest<{ params: { id?: string }; url: string }>();
    const parsed = idSchema.safeParse(request.params.id);
    if (!parsed.success) throw new ApiException(90004);
    await this.service.assertOwned(
      this.cls.get<IdentityContext>("identityContext"),
      parsed.data,
      request.url.split("?")[0]?.endsWith("/retry")
        ? "platform:onboarding:update"
        : "platform:onboarding:create",
    );
    return true;
  }
}
