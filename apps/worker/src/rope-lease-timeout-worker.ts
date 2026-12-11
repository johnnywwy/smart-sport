import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  createRopeLeaseTimeoutService,
  DataSourceRegistry,
} from "@smart-sport/server";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";

export const ropeLeaseTimeoutQueue = "rope-lease-timeout";
/** 每分钟回收过期跳绳租约（下课/回箱之外的时间兜底）。 */
export class RopeLeaseTimeoutWorker {
  private readonly sources: DataSourceRegistry;
  private readonly ownsSources: boolean;
  private readonly service: ReturnType<typeof createRopeLeaseTimeoutService>;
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
    this.service = createRopeLeaseTimeoutService(this.sources);
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => {});
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "rope-lease-timeout",
        Boolean(process.stdout.isTTY),
      ),
    );
  }

  async start() {
    await this.connection.connect();
    this.queue = new Queue(ropeLeaseTimeoutQueue, {
      connection: this.connection,
      prefix: this.config.WORKER_QUEUE_PREFIX,
    });
    this.worker = new Worker(
      ropeLeaseTimeoutQueue,
      async () => this.reconcile(),
      {
        connection: this.connection,
        prefix: this.config.WORKER_QUEUE_PREFIX,
        concurrency: 1,
      },
    );
    this.worker.on("error", () => this.logger.error("跳绳租约超时队列异常"));
    this.worker.on("failed", () =>
      this.logger.error("跳绳租约超时回收失败，等待重试"),
    );
    await this.queue.upsertJobScheduler(
      "every-minute-shanghai",
      { pattern: "* * * * *", tz: "Asia/Shanghai" },
      {
        name: "reconcile",
        data: {},
        opts: {
          attempts: 2,
          backoff: { type: "exponential", delay: 1000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      },
    );
    this.startup = this.reconcile().then(() => undefined);
    await this.startup;
    this.logger.info("跳绳租约超时回收任务已就绪");
  }

  private async reconcile() {
    try {
      const result = await this.service.reconcile();
      if (result.released) this.logger.info(result, "跳绳租约超时回收完成");
    } catch (error) {
      this.logger.error(
        { alert: "rope_lease_timeout_failed" },
        "跳绳租约超时回收失败，等待下一次调度",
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
