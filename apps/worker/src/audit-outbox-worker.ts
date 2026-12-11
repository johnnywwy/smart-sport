import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import {
  AuditOutboxConsumer,
  type DataSourceRegistry,
} from "@smart-sport/server";
import { OutboxConsumerWorker } from "./outbox-consumer-worker.js";

/**
 * 独立数据源审计回写：本地 outbox 的 audit.recorded 事件由平台库消费者
 * 幂等写入 audit_logs，与业务分处两库，不阻塞请求线程。
 */
export class AuditOutboxWorker {
  private readonly consumer: OutboxConsumerWorker;
  private readonly handler = new AuditOutboxConsumer();

  constructor(
    config: WorkerConfig,
    database: DatabaseConfig,
    sharedSources?: DataSourceRegistry,
  ) {
    this.consumer = new OutboxConsumerWorker(
      config,
      database,
      {
        topic: "audit.recorded",
        consumer: "audit.platform",
        targetDatasource: "default",
        effect: (tx, event) => this.handler.handle(tx, event),
      },
      sharedSources,
    );
  }

  start() {
    return this.consumer.start();
  }

  beforeApplicationShutdown() {
    return this.consumer.beforeApplicationShutdown();
  }
}
