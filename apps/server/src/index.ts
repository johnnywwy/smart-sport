/** worker通过公开入口复用基础设施和服务，不启动HTTP应用。 */

export {
  type OutboxReference,
  type OutboxTopic,
  outboxReferenceSchema,
  outboxTopicSchema,
} from "@smart-sport/contracts";
export { DataSourceRegistry } from "./database/registry.js";
export {
  TenantMigrator,
  TenantRepository,
  TenantService,
} from "./infra/tenant/index.js";
export { ProvisionRepository } from "./infra/tenant/provision.repository.js";
export {
  provisionJobSchema,
  provisionQueue,
} from "./infra/tenant/provision-job.js";
export { createFieldEncryptionService } from "./modules/foundation/field-encryption/index.js";
export { createJobExecutions } from "./modules/foundation/jobs/job-execution.module.js";
export { EmailMessagesDao } from "./modules/foundation/notifications/index.js";
export { AuditOutboxConsumer } from "./modules/foundation/outbox/audit-outbox-consumer.service.js";
export {
  createOutboxServices,
  OutboxConsumerService,
  OutboxDispatcherService,
  type OutboxEvent,
  OutboxService,
  type OutboxTransaction,
  outboxJobId,
  outboxQueue,
} from "./modules/foundation/outbox/index.js";
export { createRetentionService } from "./modules/foundation/retention/index.js";
export {
  BindCodesRepository,
  GuardianLinksRepository,
  MobileLoginRepository,
  MobileLoginSyncConsumer,
  syncStudentLoginInTransaction,
} from "./modules/platform/mobile/index.js";
export { createOnboardingExecution } from "./modules/platform/onboarding/index.js";
export { createSubscriptionLifecycle } from "./modules/platform/subscription/index.js";
export { createAgentGrantExpiryService } from "./modules/school/agent-grant-expiry/index.js";
export { createPromotionTimeoutService } from "./modules/school/promotion-transfers/index.js";
export { createRopeLeaseTimeoutService } from "./modules/school/rope/index.js";
export { createTransferTimeoutService } from "./modules/school/transfers/index.js";
