import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  createJobExecutions,
  type OutboxReference,
  outboxQueue,
  outboxReferenceSchema,
} from "@smart-sport/server";
import { UnrecoverableError, Worker } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";

type JobExecutions = Awaited<ReturnType<typeof createJobExecutions>>;

/**
 * 学年切换消费者：请求线程只登记记录与任务，这里按学校执行升级或撤回，
 * 与导入导出消费者隔离，避免长事务阻塞其它任务。
 */
export class RolloverWorker {
  private readonly connection: Redis;
  private readonly logger: ReturnType<typeof pino>;
  private workers: Worker[] = [];
  private executions?: JobExecutions;
  private stopping?: Promise<void>;

  constructor(
    private readonly config: WorkerConfig,
    private readonly database: DatabaseConfig,
  ) {
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "rollover",
        Boolean(process.stdout.isTTY),
      ),
    );
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => this.logger.warn("学年切换队列连接异常"));
  }

  async start() {
    await this.connection.connect();
    if (this.stopping) return;
    const executions = await createJobExecutions({
      config: this.config,
      database: this.database,
    });
    this.executions = executions;
    this.workers = [
      this.create("rollover.run.requested", (reference) =>
        executions.rollover.run(reference),
      ),
      this.create("rollover.undo.requested", (reference) =>
        executions.rollover.undo(reference),
      ),
    ];
    for (const worker of this.workers) {
      await worker.waitUntilReady();
      if (this.stopping) return;
      void worker.run().catch(async () => {
        process.exitCode = 1;
        this.logger.error("学年切换消费循环终止");
        await this.beforeApplicationShutdown();
      });
    }
    this.logger.info(
      {
        queues: [
          outboxQueue("rollover.run.requested"),
          outboxQueue("rollover.undo.requested"),
        ],
      },
      "学年切换消费者已就绪",
    );
  }

  private create(
    topic: "rollover.run.requested" | "rollover.undo.requested",
    run: (reference: OutboxReference) => Promise<unknown>,
  ) {
    const worker = new Worker(
      outboxQueue(topic),
      async (job) => {
        const parsed = outboxReferenceSchema.safeParse(job.data);
        if (job.name !== topic || !parsed.success)
          throw new UnrecoverableError("学年切换事件参数无效");
        try {
          return await run(parsed.data);
        } catch {
          throw new Error("学年切换事件执行失败，请检查任务并重试");
        }
      },
      {
        connection: this.connection,
        prefix: this.config.WORKER_QUEUE_PREFIX,
        concurrency: 1,
        autorun: false,
        removeOnComplete: { count: 100 },
      },
    );
    worker.on("error", () => this.logger.error("学年切换消费者运行异常"));
    worker.on("failed", (job) => {
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1))
        this.logger.error(
          { alert: "rollover_consumption_exhausted", eventJobId: job.id },
          "学年切换事件消费重试耗尽，任务已保留",
        );
    });
    return worker;
  }

  beforeApplicationShutdown() {
    this.stopping ??= this.stop();
    return this.stopping;
  }

  private async stop() {
    for (const worker of this.workers) await worker.close();
    await this.executions?.close();
    this.connection.disconnect();
  }
}
