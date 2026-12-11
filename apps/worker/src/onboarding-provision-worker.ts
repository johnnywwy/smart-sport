import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  createOnboardingExecution,
  DataSourceRegistry,
  outboxQueue,
  outboxReferenceSchema,
} from "@smart-sport/server";
import { UnrecoverableError, Worker } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";

/** 只消费已提交开通事件的引用，学校与发起人取自数据库。 */
export class OnboardingProvisionWorker {
  private readonly sources: DataSourceRegistry;
  private readonly ownsSources: boolean;
  private readonly connection: Redis;
  private readonly logger: ReturnType<typeof pino>;
  private worker?: Worker;
  private stopping: Promise<void> | undefined;

  constructor(
    private readonly config: WorkerConfig,
    database: DatabaseConfig,
    sharedSources?: DataSourceRegistry,
  ) {
    this.ownsSources = !sharedSources;
    this.sources = sharedSources ?? new DataSourceRegistry(database);
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "onboarding-provision",
        Boolean(process.stdout.isTTY),
      ),
    );
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => this.logger.warn("学校开通队列连接异常"));
  }

  async start() {
    await this.connection.connect();
    if (this.stopping) return;
    const execution = createOnboardingExecution(this.sources);
    const worker = new Worker(
      outboxQueue("onboarding.provision.requested"),
      async (job) => {
        const parsed = outboxReferenceSchema.safeParse(job.data);
        if (job.name !== "onboarding.provision.requested" || !parsed.success)
          throw new UnrecoverableError("学校开通事件参数无效");
        try {
          return await execution.execute(parsed.data);
        } catch {
          throw new Error("学校开通事件执行失败，请检查任务并重试");
        }
      },
      {
        connection: this.connection,
        prefix: this.config.WORKER_QUEUE_PREFIX,
        concurrency: 5,
        autorun: false,
        removeOnComplete: { count: 100 },
      },
    );
    this.worker = worker;
    worker.on("error", () => this.logger.error("学校开通消费者运行异常"));
    worker.on("failed", (job) => {
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1))
        this.logger.error(
          { alert: "onboarding_consumption_exhausted", eventJobId: job.id },
          "学校开通事件消费重试耗尽，任务已保留",
        );
    });
    await worker.waitUntilReady();
    if (this.stopping) return;
    this.logger.info(
      { queue: outboxQueue("onboarding.provision.requested") },
      "学校开通消费者已就绪",
    );
    void worker
      .run()
      .catch(async () => {
        process.exitCode = 1;
        this.logger.error("学校开通消费循环终止");
        await this.beforeApplicationShutdown();
      })
      .catch(() => this.logger.error("学校开通资源关闭失败"));
  }

  beforeApplicationShutdown() {
    this.stopping ??= this.stop();
    return this.stopping;
  }

  private async stop() {
    try {
      await this.worker?.close();
    } finally {
      this.connection.disconnect();
      if (this.ownsSources) await this.sources.onApplicationShutdown();
    }
  }
}
