import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  createTransferTimeoutService,
  DataSourceRegistry,
} from "@smart-sport/server";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";

export const transferTimeoutQueue = "transfer-timeout";
/** 每日上海 01:30 回收：7 天提醒原学校，30 天自动关闭并通知发起方。 */
export class TransferTimeoutWorker {
  private readonly sources: DataSourceRegistry;
  private readonly ownsSources: boolean;
  private readonly service: ReturnType<typeof createTransferTimeoutService>;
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
    this.service = createTransferTimeoutService(this.sources);
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => {});
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "transfer-timeout",
        Boolean(process.stdout.isTTY),
      ),
    );
  }

  async start() {
    await this.connection.connect();
    this.queue = new Queue(transferTimeoutQueue, {
      connection: this.connection,
      prefix: this.config.WORKER_QUEUE_PREFIX,
    });
    this.worker = new Worker(
      transferTimeoutQueue,
      async () => this.reconcile(),
      {
        connection: this.connection,
        prefix: this.config.WORKER_QUEUE_PREFIX,
        concurrency: 1,
      },
    );
    this.worker.on("error", () => this.logger.error("转学超时队列异常"));
    this.worker.on("failed", () =>
      this.logger.error("转学超时批次失败，等待重试"),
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
    this.logger.info("转学超时回收任务已就绪");
  }

  private async reconcile() {
    try {
      const result = await this.service.reconcile();
      if (result.reminded || result.closed)
        this.logger.info(result, "转学超时回收完成");
    } catch (error) {
      this.logger.error(
        { alert: "transfer_timeout_failed" },
        "转学超时回收失败，等待下一次调度",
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
