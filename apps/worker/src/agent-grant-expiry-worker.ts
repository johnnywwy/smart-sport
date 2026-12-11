import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  createAgentGrantExpiryService,
  DataSourceRegistry,
} from "@smart-sport/server";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";

export const agentGrantExpiryQueue = "agent-grant-expiry";
/** 每日上海 02:15 处理代理商授权到期提醒与审计；启动补算，失败抛错由 BullMQ 重试。 */
export class AgentGrantExpiryWorker {
  private readonly sources: DataSourceRegistry;
  private readonly ownsSources: boolean;
  private readonly service: ReturnType<typeof createAgentGrantExpiryService>;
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
    this.service = createAgentGrantExpiryService(this.sources);
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => {});
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "agent-grant-expiry",
        Boolean(process.stdout.isTTY),
      ),
    );
  }

  async start() {
    await this.connection.connect();
    this.queue = new Queue(agentGrantExpiryQueue, {
      connection: this.connection,
      prefix: this.config.WORKER_QUEUE_PREFIX,
    });
    this.worker = new Worker(
      agentGrantExpiryQueue,
      async () => this.reconcile(),
      {
        connection: this.connection,
        prefix: this.config.WORKER_QUEUE_PREFIX,
        concurrency: 1,
      },
    );
    this.worker.on("error", () => this.logger.error("授权到期处理队列异常"));
    this.worker.on("failed", () =>
      this.logger.error("授权到期处理批次失败，等待重试"),
    );
    await this.queue.upsertJobScheduler(
      "daily-shanghai-0215",
      { pattern: "0 15 2 * * *", tz: "Asia/Shanghai" },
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
    this.logger.info("代理商授权到期任务已就绪");
  }

  private async reconcile() {
    const result = await this.service.reconcile();
    if (result.renewed > 0 || result.expiredAudited > 0 || result.failed > 0)
      this.logger.info(result, "代理商授权到期处理完成");
    if (result.failed > 0) throw new Error("部分授权到期处理失败");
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
