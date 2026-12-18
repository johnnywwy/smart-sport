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
 * 导入确认与导出生成的后台消费者：请求线程只登记任务与事件，
 * 这里按主题消费 outbox 引用、回源执行并把结果收敛到任务与业务记录。
 */
export class FoundationJobsWorker {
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
        "foundation-jobs",
        Boolean(process.stdout.isTTY),
      ),
    );
    this.connection = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: null,
    });
    this.connection.on("error", () => this.logger.warn("导入导出队列连接异常"));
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
      this.create("import.confirm.requested", (reference) =>
        executions.imports.execute(reference),
      ),
      this.create("export.create.requested", (reference) =>
        executions.exports.execute(reference),
      ),
      this.create("import.undo.requested", (reference) =>
        executions.importsUndo.execute(reference),
      ),
      this.create("tenant.export.requested", (reference) =>
        executions.tenantExports.execute(reference),
      ),
    ];
    for (const worker of this.workers) {
      await worker.waitUntilReady();
      if (this.stopping) return;
      void worker.run().catch(async () => {
        process.exitCode = 1;
        this.logger.error("导入导出消费循环终止");
        await this.beforeApplicationShutdown();
      });
    }
    this.logger.info(
      {
        queues: [
          outboxQueue("import.confirm.requested"),
          outboxQueue("import.undo.requested"),
          outboxQueue("export.create.requested"),
          outboxQueue("tenant.export.requested"),
        ],
      },
      "导入导出消费者已就绪",
    );
  }

  private create(
    topic:
      | "import.confirm.requested"
      | "import.undo.requested"
      | "export.create.requested"
      | "tenant.export.requested",
    run: (reference: OutboxReference) => Promise<unknown>,
  ) {
    const worker = new Worker(
      outboxQueue(topic),
      async (job) => {
        const parsed = outboxReferenceSchema.safeParse(job.data);
        if (job.name !== topic || !parsed.success)
          throw new UnrecoverableError("导入导出事件参数无效");
        try {
          return await run(parsed.data);
        } catch (error) {
          if (error instanceof UnrecoverableError) throw error;
          this.logger.error(
            {
              topic,
              jobId: job.id,
              err: error instanceof Error ? error.message : String(error),
            },
            "导入导出事件执行失败，等待重试",
          );
          throw error instanceof Error
            ? error
            : new Error("导入导出事件执行失败，请检查任务并重试");
        }
      },
      {
        connection: this.connection,
        prefix: this.config.WORKER_QUEUE_PREFIX,
        concurrency: 2,
        autorun: false,
        removeOnComplete: { count: 100 },
      },
    );
    worker.on("error", () => this.logger.error("导入导出消费者运行异常"));
    worker.on("failed", (job) => {
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1))
        this.logger.error(
          {
            alert: "foundation_jobs_consumption_exhausted",
            eventJobId: job.id,
          },
          "导入导出事件消费重试耗尽，任务已保留",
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
