import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  createRetentionService,
  DataSourceRegistry,
} from "@smart-sport/server";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";

export const retentionQueue = "data-retention";
/** 每日上海 02:00 按保留期清理超期数据；启动补算，失败抛错由 BullMQ 重试。 */
export class RetentionWorker {
  private readonly sources: DataSourceRegistry;
  private readonly ownsSources: boolean;
  private readonly service: ReturnType<typeof createRetentionService>;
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
    this.service = createRetentionService(this.sources);
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => {});
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "data-retention",
        Boolean(process.stdout.isTTY),
      ),
    );
  }

  async start() {
    await this.connection.connect();
    this.queue = new Queue(retentionQueue, {
      connection: this.connection,
      prefix: this.config.WORKER_QUEUE_PREFIX,
    });
    this.worker = new Worker(retentionQueue, async () => this.reconcile(), {
      connection: this.connection,
      prefix: this.config.WORKER_QUEUE_PREFIX,
      concurrency: 1,
    });
    this.worker.on("error", () => this.logger.error("数据保留清理队列异常"));
    this.worker.on("failed", () =>
      this.logger.error("数据保留清理批次失败，等待重试"),
    );
    await this.queue.upsertJobScheduler(
      "daily-shanghai-0200",
      { pattern: "0 0 2 * * *", tz: "Asia/Shanghai" },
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
    this.logger.info("数据保留清理任务已就绪");
  }

  private async reconcile() {
    const result = await this.service.reconcile();
    const purged =
      result.public.auditLogs +
      result.public.loginLogs +
      result.public.handledTodos +
      result.public.readNotifications +
      result.public.publishedOutboxEvents +
      result.public.softDeletedPublicRows +
      result.schoolRows;
    if (purged > 0)
      this.logger.info(
        {
          public: result.public,
          schools: result.schools,
          schoolRows: result.schoolRows,
        },
        "数据保留清理完成",
      );
    if (result.failedSchools.length > 0)
      throw new Error("部分学校库保留清理失败");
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
