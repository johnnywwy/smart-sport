import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  createPromotionTimeoutService,
  DataSourceRegistry,
} from "@smart-sport/server";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";

export const promotionTimeoutQueue = "promotion-timeout";
/** 每日上海 01:30 回收：7 天提醒目标学校，30 天自动关闭并通知原学校。 */
export class PromotionTimeoutWorker {
  private readonly sources: DataSourceRegistry;
  private readonly ownsSources: boolean;
  private readonly service: ReturnType<typeof createPromotionTimeoutService>;
  private readonly connection: Redis;
  private readonly logger: ReturnType<typeof pino>;
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private startup: Promise<void> | undefined;

  constructor(
    private readonly config: WorkerConfig,
    database: DatabaseConfig,
    sharedSources?: DataSourceRegistry,
  ) {
    this.ownsSources = !sharedSources;
    this.sources = sharedSources ?? new DataSourceRegistry(database);
    this.service = createPromotionTimeoutService(this.sources);
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => {});
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "promotion-timeout",
        Boolean(process.stdout.isTTY),
      ),
    );
  }

  async start() {
    await this.connection.connect();
    this.queue = new Queue(promotionTimeoutQueue, {
      connection: this.connection,
      prefix: this.config.WORKER_QUEUE_PREFIX,
    });
    this.worker = new Worker(
      promotionTimeoutQueue,
      async () => this.reconcile(),
      {
        connection: this.connection,
        prefix: this.config.WORKER_QUEUE_PREFIX,
        concurrency: 1,
      },
    );
    this.worker.on("error", () => this.logger.error("升学转入超时队列异常"));
    this.worker.on("failed", () =>
      this.logger.error("升学转入超时批次失败，等待重试"),
    );
    await this.queue.upsertJobScheduler(
      "daily-shanghai-0130",
      { pattern: "0 30 1 * * *", tz: "Asia/Shanghai" },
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
    this.logger.info("升学转入超时回收任务已就绪");
  }

  private async reconcile() {
    try {
      const result = await this.service.reconcile();
      if (result.reminded || result.closed)
        this.logger.info(result, "升学转入超时回收完成");
    } catch (error) {
      this.logger.error(
        { alert: "promotion_timeout_failed" },
        "升学转入超时回收失败，等待下一次调度",
      );
      throw error;
    }
  }

  async beforeApplicationShutdown() {
    try {
      await Promise.all([this.worker?.close(), this.queue?.close()]);
    } finally {
      this.connection.disconnect();
      if (this.ownsSources) await this.sources.onApplicationShutdown();
    }
  }
}
