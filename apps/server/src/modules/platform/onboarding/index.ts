export { OnboardingController } from "./onboarding.controller.js";
export { OnboardingRepository } from "./onboarding.repository.js";
export { OnboardingService } from "./onboarding.service.js";
export { OnboardingAdministratorService } from "./onboarding-administrator.service.js";
export { OnboardingCompletionService } from "./onboarding-completion.service.js";
export { OnboardingResourceGuard } from "./onboarding-resource.guard.js";
export { OnboardingSubmissionService } from "./onboarding-submission.service.js";

import type { DataSourceRegistry } from "../../../database/registry.js";
import {
  TenantMigrator,
  TenantRepository,
} from "../../../infra/tenant/index.js";
import { createOutboxServices } from "../../foundation/outbox/index.js";
import {
  TaskExecutionService,
  TasksRepository,
} from "../../foundation/tasks/index.js";
import { OnboardingExecutionRepository } from "./onboarding-execution.repository.js";
import { OnboardingExecutionService } from "./onboarding-execution.service.js";

export { OnboardingExecutionService } from "./onboarding-execution.service.js";
/** worker组合业务执行器，不加载HTTP应用或引入模块内部仓储。 */
export function createOnboardingExecution(sources: DataSourceRegistry) {
  return new OnboardingExecutionService(
    new OnboardingExecutionRepository(sources),
    new TenantMigrator(sources, new TenantRepository(sources.get().db)),
    new TaskExecutionService(new TasksRepository(sources.get().db)),
    createOutboxServices(sources).consumer,
  );
}
