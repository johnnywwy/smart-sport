import { Inject, Injectable, Optional } from "@nestjs/common";
import {
  idSchema,
  taskSummarySchema,
  versionSchema,
} from "@smart-sport/contracts";
import { planTaskTransition, type TaskCommand } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import { IdentityContextService } from "../../platform/identity-context/index.js";
import { NotificationsService } from "../notifications/index.js";
import { taskResponse, taskState } from "./task-mapper.js";
import {
  type TaskRow,
  TasksRepository,
  type TaskTransaction,
} from "./tasks.repository.js";

@Injectable()
export class TaskExecutionService {
  constructor(
    @Inject(TasksRepository) private readonly repository: TasksRepository,
    @Optional()
    @Inject(IdentityContextService)
    private readonly contexts?: IdentityContextService,
    @Optional()
    @Inject(NotificationsService)
    private readonly notifications?: NotificationsService,
  ) {}
  /** 仅供内部执行程序取检查点；没有HTTP入口，不包含任意业务载荷或存储地址。 */
  async checkpoint(id: string, tx?: TaskTransaction) {
    const run = async (tx: TaskTransaction) => {
      const row = await this.repository.lock(
        tx,
        idSchema.parse(id).toLowerCase(),
      );
      if (!row) throw new ApiException(90004);
      return taskResponse(row);
    };
    return tx ? run(tx) : this.repository.transaction(run);
  }
  /** 执行程序必须持当前版本；可加入业务事务，重复消费者和旧检查点不能覆盖任务状态。 */
  async transition(
    id: string,
    version: number,
    command: Exclude<TaskCommand, { action: "cancel" }>,
    tx?: TaskTransaction,
  ) {
    idSchema.parse(id);
    versionSchema.parse(version);
    if (command.action === "progress" || command.action === "finish")
      taskSummarySchema.parse(command.summary);
    const run = async (transaction: TaskTransaction) => {
      const row = await this.repository.lock(transaction, id.toLowerCase());
      if (!row) throw new ApiException(90004);
      if (row.version !== version) throw new ApiException(90002);
      return taskResponse(await this.apply(transaction, row, command));
    };
    return tx ? run(tx) : this.repository.transaction(run);
  }
  /** 模块内部共用同一状态机；外部只经transition调用，不暴露Repository写入。 */
  async apply(tx: TaskTransaction, row: TaskRow, command: TaskCommand) {
    const plan = planTaskTransition(taskState(row), command);
    if ("error" in plan) {
      if (plan.error === 90001)
        throw new ApiException(90001, {
          fields: { _request: ["进度和统计不能回退或超出有效范围"] },
        });
      throw new ApiException(plan.error);
    }
    const { state } = plan;
    const now = new Date();
    const saved = await this.repository.save(tx, row, {
      status: state.status,
      progress: state.progress,
      summary: state.summary,
      cancelRequestedAt:
        row.cancelRequestedAt ?? (state.cancelRequested ? now : null),
      startedAt: row.startedAt ?? (command.action === "start" ? now : null),
      finishedAt: ["queued", "running"].includes(state.status) ? null : now,
      error:
        state.status === "failed" ? "任务执行失败，请重试或联系管理员" : null,
    });
    if (
      command.action !== "cancel" &&
      ["succeeded", "partial", "failed"].includes(saved.status)
    )
      await this.notifyCompletion(tx, saved);
    return saved;
  }

  /** 任务终态在业务事务内给归属身份发一条站内消息；找不到身份时静默跳过。 */
  private async notifyCompletion(tx: TaskTransaction, task: TaskRow) {
    const { contexts, notifications } = this;
    if (!contexts || !notifications) return;
    const context = await contexts.load(task.identityId).catch(() => null);
    if (!context) return;
    const label = typeLabels[task.type];
    const status =
      task.status === "failed"
        ? "失败"
        : task.status === "partial"
          ? "部分成功"
          : "完成";
    await notifications.emit(tx, null, {
      userId: context.userId,
      identityId: task.identityId,
      client: "admin",
      category: "task",
      title: `${label}任务已${status}`,
      content: `${label}任务已${status}：共 ${task.summary.total ?? 0} 条，成功 ${task.summary.succeeded ?? 0} 条。可在任务中心查看结果。`,
      link: null,
    });
  }

  /**
   * 任务执行完成后关联结果文件（导入失败行、导出产物）。带版本乐观锁，
   * 只更新 result_file_id，不改状态机与统计，供业务模块在结束时调用。
   */
  async attachResultFile(
    id: string,
    version: number,
    fileId: string,
    tx?: TaskTransaction,
  ) {
    idSchema.parse(id);
    versionSchema.parse(version);
    idSchema.parse(fileId);
    const run = async (transaction: TaskTransaction) => {
      const row = await this.repository.lock(transaction, id.toLowerCase());
      if (!row) throw new ApiException(90004);
      if (row.version !== version) throw new ApiException(90002);
      return taskResponse(
        await this.repository.save(transaction, row, {
          resultFileId: fileId.toLowerCase(),
        }),
      );
    };
    return tx ? run(tx) : this.repository.transaction(run);
  }
}

const typeLabels: Record<TaskRow["type"], string> = {
  import: "导入",
  export: "导出",
  provision: "学校开通",
  rollover: "学年切换",
  tenant_export: "学校库导出",
};
