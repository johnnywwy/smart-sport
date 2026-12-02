import { Inject, Injectable } from "@nestjs/common";
import {
  type ExportRequest,
  exportRequestSchema,
  type OutboxReference,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { SubscriptionStateService } from "../../platform/subscription/index.js";
import { ClassesService } from "../../school/classes/index.js";
import { StudentsService } from "../../school/students/index.js";
import { TeachersService } from "../../school/teachers/index.js";
import { TeachingClassesService } from "../../school/teaching-classes/index.js";
import { FilesService } from "../files/index.js";
import { OutboxConsumerService, type OutboxEvent } from "../outbox/index.js";
import { TaskExecutionService } from "../tasks/index.js";
import { buildExportWorkbook, type ExportCell } from "./excel-export.js";
import { exportFeatureDefinitions } from "./export-features.js";
import {
  type ExportRequestRow,
  ExportsRepository,
  type ExportTransaction,
} from "./exports.repository.js";

const genderLabel = (gender: 1 | 2) => (gender === 1 ? "男" : "女");
const activeLabel = (status: 0 | 1) => (status === 1 ? "启用" : "停用");
const stageLabel = (stage: number) =>
  ({ 1: "小学", 2: "初中", 3: "高中", 4: "大学" })[stage] ?? `学段${stage}`;
const studentStatusLabel = (status: string) =>
  ({
    studying: "在读",
    transferred_out: "已转出",
    graduated: "已毕业",
    suspended: "休学",
  })[status] ?? status;

/**
 * 导出的 worker 执行器：请求线程只登记任务与导出请求，这里按同一筛选条件
 * 分页取全量可见数据、生成带水印的 xlsx 并关联任务产物。
 */
@Injectable()
export class ExportsExecutionService {
  constructor(
    @Inject(ExportsRepository) private readonly repository: ExportsRepository,
    @Inject(TaskExecutionService) private readonly tasks: TaskExecutionService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(SubscriptionStateService)
    private readonly subscriptions: SubscriptionStateService,
    @Inject(StudentsService) private readonly students: StudentsService,
    @Inject(ClassesService) private readonly classes: ClassesService,
    @Inject(TeachersService) private readonly teachers: TeachersService,
    @Inject(TeachingClassesService)
    private readonly teachingClasses: TeachingClassesService,
    @Inject(OutboxConsumerService)
    private readonly consumer: OutboxConsumerService,
  ) {}

  async execute(reference: OutboxReference) {
    if (reference.datasource !== "default") throw new Error("导出事件来源无效");
    const event = await this.consumer.read(
      "export.create.requested",
      reference,
    );
    const requestId = event.payload.recordId;
    let outcome: "done" | "failed" | "skipped" = "skipped";
    try {
      const claim = await this.claim(requestId);
      if (claim) {
        const succeeded = await this.run(claim.request);
        outcome = succeeded ? "done" : "failed";
      }
    } catch {
      // 驱动异常与隐私数据不进入任务、导出请求或队列错误。
      outcome = "failed";
    }
    if (outcome === "skipped") return { skipped: true };
    return this.settle(reference, event, requestId, outcome);
  }

  /** 抢占：锁定 queued/running 请求并启动任务；终态请求直接跳过。 */
  private async claim(requestId: string) {
    const request = await this.repository.requestById(requestId);
    if (!request || request.status === "done") return null;
    const task = await this.tasks.checkpoint(request.taskId);
    if (task.status === "cancelled" || task.status === "succeeded") return null;
    if (task.status === "queued")
      await this.tasks.transition(task.id, task.version, { action: "start" });
    return { request };
  }

  private async run(request: ExportRequestRow) {
    const input = exportRequestSchema.parse(
      request.payload as Record<string, unknown>,
    );
    const definition = exportFeatureDefinitions[input.feature];
    const actor = await this.contexts.load(request.identityId, "admin");
    await this.subscriptions.requireOperation(
      request.schoolId,
      "school",
      "export",
      actor,
    );
    const { sheetName, headers, rows } = await this.loadRows(
      actor,
      request.schoolId,
      input,
      request.includeSensitive,
    );
    const task = await this.tasks.checkpoint(request.taskId);
    const buffer = buildExportWorkbook({
      sheetName,
      watermark: [
        `导出身份：${actor.identityId}`,
        `导出组织：${actor.orgId}`,
        `学校：${request.schoolId.toLowerCase()}`,
        `导出时间：${new Date().toISOString()}`,
        `数据条数：${rows.length}`,
      ],
      note: request.includeSensitive
        ? "本文件含明文敏感信息，仅限授权人员使用"
        : "本文件敏感字段已脱敏",
      headers,
      rows,
    });
    const stored = await this.files.storeGenerated(actor, request.schoolId, {
      filename: `${definition.label}-导出-${task.no}.xlsx`,
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer,
      purpose: "export",
    });
    await this.complete(request, {
      fileId: stored.id,
      rowCount: rows.length,
    });
    return true;
  }

  /** 产物与任务在同一个短事务里收敛；消费回执保证重复投递幂等。 */
  private complete(
    request: ExportRequestRow,
    result: { fileId: string; rowCount: number },
  ) {
    return this.repository.transaction(async (tx) => {
      const task = await this.tasks.checkpoint(request.taskId, tx);
      if (task.status !== "running") throw new Error("导出任务状态不一致");
      const finished = await this.tasks.transition(
        task.id,
        task.version,
        {
          action: "finish",
          status: "succeeded",
          summary: {
            total: result.rowCount,
            processed: result.rowCount,
            succeeded: result.rowCount,
            failed: 0,
            skipped: 0,
          },
        },
        tx,
      );
      await this.tasks.attachResultFile(
        task.id,
        finished.version,
        result.fileId,
        tx,
      );
      const saved = await this.repository.finishRequest(tx, {
        id: request.id,
        version: request.version,
        status: "done",
        fileId: result.fileId,
        rowCount: result.rowCount,
        updatedBy: request.identityId,
      });
      if (!saved) throw new Error("导出请求状态已变化");
      await this.audit(tx, request, "export.create", {
        rowCount: result.rowCount,
        includeSensitive: request.includeSensitive,
        fileId: result.fileId,
      });
    });
  }

  private settle(
    reference: OutboxReference,
    event: OutboxEvent,
    requestId: string,
    outcome: "done" | "failed",
  ) {
    return this.consumer.consume(
      "default",
      "export.create.finish",
      event.topic,
      reference,
      async (tx) => {
        const request = await this.repository.lockRequestById(tx, requestId);
        if (!request || request.status === "done") return { skipped: true };
        if (outcome === "done") return { done: true };
        const task = await this.tasks.checkpoint(request.taskId, tx);
        if (task.status === "running" || task.status === "queued")
          await this.tasks.transition(
            task.id,
            task.version,
            { action: "fail" },
            tx,
          );
        await this.repository.finishRequest(tx, {
          id: request.id,
          version: request.version,
          status: "failed",
          fileId: null,
          rowCount: 0,
          updatedBy: request.identityId,
        });
        return { failed: true };
      },
    );
  }

  private async loadRows(
    actor: IdentityContext,
    schoolId: string,
    input: ExportRequest,
    includeSensitive: boolean,
  ): Promise<{
    sheetName: string;
    headers: string[];
    rows: ExportCell[][];
  }> {
    switch (input.feature) {
      case "student": {
        const source = await this.students.exportRows(
          schoolId,
          input.query,
          actor,
          includeSensitive,
        );
        return {
          sheetName: "学生",
          headers: [
            "学号",
            "姓名",
            "性别",
            "出生日期",
            "证件类型",
            "证件号",
            "行政班",
            "教学班",
            "状态",
          ],
          rows: source.map((row) => [
            row.studentNo,
            row.name,
            genderLabel(row.gender),
            row.birthday.toISOString().slice(0, 10),
            row.idType,
            row.idNo,
            row.className,
            row.teachingClasses.join("、"),
            studentStatusLabel(row.status),
          ]),
        };
      }
      case "class": {
        const source = await this.collectPages((page) =>
          this.classes.list(
            schoolId,
            { ...input.query, page, pageSize: 100 },
            actor,
          ),
        );
        return {
          sheetName: "行政班",
          headers: [
            "学段",
            "入学年份",
            "班号",
            "班级名称",
            "显示名称",
            "年级",
            "状态",
            "学生数",
            "教师",
          ],
          rows: source.map((row) => [
            stageLabel(row.stage),
            row.entryYear,
            row.classNo,
            row.name ?? "",
            row.displayName,
            row.gradeName,
            activeLabel(row.status),
            row.studentCount,
            row.teachers
              .map((teacher) =>
                teacher.isHead
                  ? `${teacher.name}(班主任)`
                  : `${teacher.name}(${teacher.subject})`,
              )
              .join("、"),
          ]),
        };
      }
      case "teacher": {
        const source = await this.teachers.exportRows(
          schoolId,
          input.query,
          actor,
          includeSensitive,
        );
        return {
          sheetName: "教师",
          headers: ["姓名", "性别", "手机号"],
          rows: source.map((row) => [
            row.name,
            genderLabel(row.gender),
            row.phone ?? "",
          ]),
        };
      }
      case "teaching-class": {
        const source = await this.collectPages((page) =>
          this.teachingClasses.list(
            schoolId,
            { ...input.query, page, pageSize: 100 },
            actor,
          ),
        );
        return {
          sheetName: "教学班",
          headers: ["教学班名称", "运动项目", "状态", "学生数", "教师"],
          rows: source.map((row) => [
            row.name,
            row.sportItemCode ?? "",
            activeLabel(row.status),
            row.studentCount,
            row.teachers.map((teacher) => teacher.name).join("、"),
          ]),
        };
      }
    }
  }

  /** 列表接口按页返回，导出要覆盖全部可见数据，按 100 条翻页直到取满 total。 */
  private async collectPages<T>(
    load: (
      page: number,
    ) => Promise<{ items: T[]; total: number; page: number; pageSize: number }>,
  ) {
    const rows: T[] = [];
    for (let page = 1; ; page += 1) {
      const result = await load(page);
      rows.push(...result.items);
      if (result.items.length === 0 || rows.length >= result.total) break;
    }
    return rows;
  }

  private audit(
    tx: ExportTransaction,
    request: ExportRequestRow,
    action: string,
    changes: Record<string, unknown>,
  ) {
    return this.repository.audit(tx, {
      id: v7(),
      userId: null,
      identityId: request.identityId,
      orgId: request.orgId,
      schoolId: request.schoolId,
      action,
      targetType: `export_${request.feature}`,
      targetId: request.taskId,
      changes: { feature: request.feature, ...changes },
      ip: "export",
      userAgent: "export",
      traceId: v7(),
      createdAt: new Date(),
    });
  }
}
