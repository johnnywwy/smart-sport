import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  createFieldEncryptionService,
  DataSourceRegistry,
} from "@smart-sport/server";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";

export const fieldEncryptionQueue = "field-encryption";
/** 每日上海 02:30 执行字段密文重加密；启动补算，失败抛错由 BullMQ 重试。 */
export class FieldEncryptionWorker {
  private readonly sources: DataSourceRegistry;
  private readonly ownsSources: boolean;
  private readonly service: ReturnType<typeof createFieldEncryptionService>;
  private readonly connection: Redis;
  private readonly logger: ReturnType<typeof pino>;
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private startup: Promise<void> | undefined;
  private stopping: Promise<void> | undefined;

  constructor(
    private readonly config: WorkerConfig,
    database: DatabaseConfig,
    sharedSources?: DataSourceRegistry,
  ) {
    this.ownsSources = !sharedSources;
    this.sources = sharedSources ?? new DataSourceRegistry(database);
    this.service = createFieldEncryptionService(this.sources, config);
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => {});
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "field-encryption",
        Boolean(process.stdout.isTTY),
      ),
    );
  }

  async start() {
    await this.connection.connect();
    this.queue = new Queue(fieldEncryptionQueue, {
      connection: this.connection,
      prefix: this.config.WORKER_QUEUE_PREFIX,
    });
    this.worker = new Worker(
      fieldEncryptionQueue,
      async () => this.reconcile(),
      {
        connection: this.connection,
        prefix: this.config.WORKER_QUEUE_PREFIX,
        concurrency: 1,
      },
    );
    this.worker.on("error", () => this.logger.error("字段重加密队列异常"));
    this.worker.on("failed", () =>
      this.logger.error("字段重加密批次失败，等待重试"),
    );
    await this.queue.upsertJobScheduler(
      "daily-shanghai-0230",
      { pattern: "0 30 2 * * *", tz: "Asia/Shanghai" },
      {
        name: "reconcile",
        data: {},
        opts: {
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      },
    );
    this.startup = this.reconcile().then(() => undefined);
    await this.startup;
    this.logger.info("字段重加密任务已就绪");
  }

  private async reconcile() {
    const result = await this.service.reconcile();
    const updated =
      Object.values(result.public).reduce<number>((a, b) => a + b, 0) +
      Object.values(result.schoolFields).reduce<number>((a, b) => a + b, 0);
    const failed = result.publicFailed + result.schoolFailed;
    if (updated > 0 || failed > 0)
      this.logger.info(
        {
          public: result.public,
          publicFailed: result.publicFailed,
          schools: result.schools,
          schoolFields: result.schoolFields,
          schoolFailed: result.schoolFailed,
        },
        "字段密文重加密完成",
      );
    if (result.failedSchools.length > 0)
      throw new Error("部分学校库字段重加密失败");
    return result;
  }

  beforeApplicationShutdown() {
    this.stopping ??= this.stop();
    return this.stopping;
  }

  private async stop() {
    try {
      await this.startup?.catch(() => {});
      await this.worker?.close();
      await this.queue?.close();
    } finally {
      this.connection.disconnect();
      if (this.ownsSources) await this.sources.onApplicationShutdown();
    }
  }
}
