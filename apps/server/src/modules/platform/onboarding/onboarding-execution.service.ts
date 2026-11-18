import { Inject, Injectable } from "@nestjs/common";
import type { OutboxReference } from "@smart-sport/contracts";
import { v7 } from "uuid";
import { TenantMigrator } from "../../../infra/tenant/index.js";
import {
  OutboxConsumerService,
  type OutboxEvent,
} from "../../foundation/outbox/index.js";
import { TaskExecutionService } from "../../foundation/tasks/index.js";
import type {
  OnboardingRow,
  OnboardingTransaction,
} from "./onboarding.repository.js";
import { OnboardingExecutionRepository } from "./onboarding-execution.repository.js";

@Injectable()
export class OnboardingExecutionService {
  constructor(
    @Inject(OnboardingExecutionRepository)
    private readonly repository: OnboardingExecutionRepository,
    @Inject(TenantMigrator) private readonly migrator: TenantMigrator,
    @Inject(TaskExecutionService) private readonly tasks: TaskExecutionService,
    @Inject(OutboxConsumerService)
    private readonly consumer: OutboxConsumerService,
  ) {}

  /** 仅消费平台库的真实业务事件；DDL可重入，结果与消费回执同事务。 */
  async execute(reference: OutboxReference, options: { directory?: URL } = {}) {
    if (reference.datasource !== "default") throw new Error("开通事件来源无效");
    const event = await this.consumer.read(
      "onboarding.provision.requested",
      reference,
    );
    return this.repository.exclusive(event.id, async () => {
      const started = await this.start(event);
      if (!started) return { skipped: true };
      let succeeded = false;
      try {
        const result = await this.migrator.provisionSchool(started.schoolId, {
          ...options,
          actor: started.actor,
        });
        succeeded = result.status === "active";
      } catch {
        // 驱动、迁移SQL和连接参数不进入任务、草稿或队列错误。
      }
      return this.consumer.consume(
        "default",
        "onboarding.provision.finish",
        event.topic,
        reference,
        async (tx) => {
          await this.repository.lockPolicy(tx);
          const row = await this.repository.find(tx, event);
          if (row?.status !== "provisioning" || row.taskId !== started.taskId)
            return;
          if (
            (await this.repository.tenant(tx, started.schoolId))?.status !==
            "active"
          )
            succeeded = false;
          const task = await this.tasks.checkpoint(started.taskId, tx);
          if (task.status !== "running")
            throw new Error("学校开通任务状态不一致");
          if (succeeded) {
            await this.tasks.transition(
              task.id,
              task.version,
              {
                action: "finish",
                status: "succeeded",
                summary: { total: 1, processed: 1, succeeded: 1 },
              },
              tx,
            );
          } else {
            const progress = await this.tasks.transition(
              task.id,
              task.version,
              {
                action: "progress",
                progress: task.progress,
                summary: { total: 1, processed: 1, failed: 1 },
              },
              tx,
            );
            await this.tasks.transition(
              task.id,
              progress.version,
              { action: "fail" },
              tx,
            );
          }
          await this.repository.save(
            tx,
            row,
            succeeded ? "administrator" : "provision_failed",
            succeeded ? 5 : 4,
          );
          await this.audit(
            tx,
            row,
            started.actor,
            succeeded
              ? "onboarding.provision.succeeded"
              : "onboarding.provision.failed",
          );
        },
      );
    });
  }
  private start(event: OutboxEvent) {
    return this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const row = await this.repository.find(tx, event);
      if (!row || !["queued", "provisioning"].includes(row.status)) return null;
      if (!row.schoolId || !row.taskId) throw new Error("学校开通任务引用缺失");
      const initiator = await this.repository.actor(tx, row);
      if (!initiator) throw new Error("学校开通发起人缺失");
      const actor = { ...initiator, traceId: v7() };
      const task = await this.tasks.checkpoint(row.taskId, tx);
      if (task.status === "cancelled") {
        await this.repository.save(tx, row, "provision_failed", 4);
        await this.audit(tx, row, actor, "onboarding.provision.cancelled");
        return null;
      }
      if (task.status === "queued") {
        const running = await this.tasks.transition(
          task.id,
          task.version,
          { action: "start" },
          tx,
        );
        await this.tasks.transition(
          task.id,
          running.version,
          { action: "progress", progress: 10, summary: {} },
          tx,
        );
      } else if (task.status !== "running")
        throw new Error("学校开通任务状态不一致");
      if (row.status === "queued") {
        await this.repository.save(tx, row, "provisioning", 4);
        await this.audit(tx, row, actor, "onboarding.provision.started");
      }
      return { schoolId: row.schoolId, taskId: row.taskId, actor };
    });
  }
  private audit(
    tx: OnboardingTransaction,
    row: OnboardingRow,
    actor: {
      userId: string;
      identityId: string;
      orgId: string;
      traceId: string;
    },
    action: string,
  ) {
    return this.repository.audit(tx, {
      ...actor,
      schoolId: row.schoolId,
      action,
      targetType: "onboarding",
      targetId: row.id,
      changes: { taskId: row.taskId },
      createdAt: new Date(),
    });
  }
}
