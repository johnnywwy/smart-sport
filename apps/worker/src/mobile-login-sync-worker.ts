import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import {
  DataSourceRegistry,
  MobileLoginSyncConsumer,
  TenantRepository,
  TenantService,
} from "@smart-sport/server";
import { OutboxConsumerWorker } from "./outbox-consumer-worker.js";

/**
 * 学生登录映射同步消费者（T-204）：消费 school.student.no_changed，
 * 在平台库事务内按学生索引现查最新学校与学号后同步 student_logins。
 * 只在本机 worker 进程构造 TenantService 回查学校库，不走 HTTP 请求上下文。
 */
export class MobileLoginSyncWorker {
  private readonly consumer: OutboxConsumerWorker;
  private readonly handler: MobileLoginSyncConsumer;

  constructor(config: WorkerConfig, database: DatabaseConfig) {
    const sources = new DataSourceRegistry(database);
    const tenantRepository = new TenantRepository(sources.get().db);
    const tenants = new TenantService(tenantRepository, sources);
    this.handler = new MobileLoginSyncConsumer(tenants, sources.get().db);
    this.consumer = new OutboxConsumerWorker(config, database, {
      topic: "school.student.no_changed",
      consumer: "mobile.student-login-sync",
      targetDatasource: "default",
      effect: (tx, event) => this.handler.handle(tx, event),
    });
  }

  start() {
    return this.consumer.start();
  }

  beforeApplicationShutdown() {
    return this.consumer.beforeApplicationShutdown();
  }
}
