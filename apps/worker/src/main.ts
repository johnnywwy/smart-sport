import { OnboardingProvisionWorker } from "./onboarding-provision-worker.js";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { loadConfig, loadDatabaseConfig } from "@smart-sport/config/env";
import { AgentGrantExpiryWorker } from "./agent-grant-expiry-worker.js";
import { AuditOutboxWorker } from "./audit-outbox-worker.js";
import { EmailDeliveryWorker } from "./email-delivery-worker.js";
import { FieldEncryptionWorker } from "./field-encryption-worker.js";
import { FoundationJobsWorker } from "./foundation-jobs-worker.js";
import { MobileLoginSyncWorker } from "./mobile-login-sync-worker.js";
import { OutboxPublisherWorker } from "./outbox-publisher-worker.js";
import { PromotionTimeoutWorker } from "./promotion-timeout-worker.js";
import { QueueWorker, WORKER_CONFIG } from "./queue-worker.js";
import { RetentionWorker } from "./retention-worker.js";
import { RolloverWorker } from "./rollover-worker.js";
import { SchoolProvisionWorker } from "./school-provision-worker.js";
import { SubscriptionStatusWorker } from "./subscription-status-worker.js";
import { TransferTimeoutWorker } from "./transfer-timeout-worker.js";

const config = loadConfig("worker");
const database = loadDatabaseConfig();

@Module({
  providers: [
    QueueWorker,
    {
      provide: OnboardingProvisionWorker,
      useFactory: () => new OnboardingProvisionWorker(config, database),
    },
    {
      provide: SubscriptionStatusWorker,
      useFactory: () => new SubscriptionStatusWorker(config, database),
    },
    {
      provide: TransferTimeoutWorker,
      useFactory: () => new TransferTimeoutWorker(config, database),
    },
    {
      provide: PromotionTimeoutWorker,
      useFactory: () => new PromotionTimeoutWorker(config, database),
    },
    {
      provide: OutboxPublisherWorker,
      useFactory: () => new OutboxPublisherWorker(config, database),
    },
    {
      provide: FoundationJobsWorker,
      useFactory: () => new FoundationJobsWorker(config, database),
    },
    {
      provide: RolloverWorker,
      useFactory: () => new RolloverWorker(config, database),
    },
    {
      provide: AuditOutboxWorker,
      useFactory: () => new AuditOutboxWorker(config, database),
    },
    {
      provide: MobileLoginSyncWorker,
      useFactory: () => new MobileLoginSyncWorker(config, database),
    },
    {
      provide: EmailDeliveryWorker,
      useFactory: () => new EmailDeliveryWorker(config, database),
    },
    { provide: WORKER_CONFIG, useValue: config },
    {
      provide: RetentionWorker,
      useFactory: () => new RetentionWorker(config, database),
    },
    {
      provide: SchoolProvisionWorker,
      useFactory: () => new SchoolProvisionWorker(config, database),
    },
    {
      provide: FieldEncryptionWorker,
      useFactory: () => new FieldEncryptionWorker(config, database),
    },
    {
      provide: AgentGrantExpiryWorker,
      useFactory: () => new AgentGrantExpiryWorker(config, database),
    },
  ],
})
class WorkerModule {}

const app = await NestFactory.createApplicationContext(WorkerModule);
app.enableShutdownHooks();

try {
  await app.get(QueueWorker).start();
  await app.get(SchoolProvisionWorker).start();
  await app.get(OnboardingProvisionWorker).start();
  await app.get(OutboxPublisherWorker).start();
  await app.get(FoundationJobsWorker).start();
  await app.get(RolloverWorker).start();
  await app.get(EmailDeliveryWorker).start();
  await app.get(AuditOutboxWorker).start();
  await app.get(MobileLoginSyncWorker).start();
  await app.get(SubscriptionStatusWorker).start();
  await app.get(TransferTimeoutWorker).start();
  await app.get(PromotionTimeoutWorker).start();
  await app.get(RetentionWorker).start();
  await app.get(FieldEncryptionWorker).start();
  await app.get(AgentGrantExpiryWorker).start();
} catch {
  console.error("worker 启动失败，请检查 Redis 与 BullMQ 配置");
  process.exitCode = 1;
  await app.close();
}
