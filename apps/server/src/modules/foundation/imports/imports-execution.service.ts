import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { OutboxReference } from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { ObjectStorage } from "../../../infra/storage/object-storage.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import {
  ClassesService,
  ClassMutationsService,
} from "../../school/classes/index.js";
import {
  CollegeMutationsService,
  CollegesService,
} from "../../school/colleges/index.js";
import { ScoresService } from "../../school/scores/index.js";
import { StudentMutationsService } from "../../school/students/index.js";
import { TeacherMutationsService } from "../../school/teachers/index.js";
import { TeachingClassMutationsService } from "../../school/teaching-classes/index.js";
import { FilesRepository, FilesService } from "../files/index.js";
import { OutboxConsumerService, type OutboxEvent } from "../outbox/index.js";
import { TaskExecutionService } from "../tasks/index.js";
import { parseImportWorkbook } from "./excel-import.js";
import {
  buildFailureWorkbook,
  type ImportFailure,
} from "./import-failure-file.js";
import {
  type ImportBatchRow,
  ImportsRepository,
  type ImportTransaction,
} from "./imports.repository.js";

/**
 * 导入确认的 worker 执行器：请求线程只登记批次与事件，这里重新读取私有文件、
 * 逐行写入业务数据，并把批次、任务与失败行文件收敛到终态。
 */
@Injectable()
export class ImportsExecutionService {
  constructor(
    @Inject(ImportsRepository) private readonly batches: ImportsRepository,
    @Inject(FilesRepository) private readonly files: FilesRepository,
    @Inject(FilesService) private readonly storedFiles: FilesService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
    @Inject(TaskExecutionService) private readonly tasks: TaskExecutionService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ClassesService) private readonly classes: ClassesService,
    @Inject(StudentMutationsService)
    private readonly studentMutations: StudentMutationsService,
    @Inject(ClassMutationsService)
    private readonly classMutations: ClassMutationsService,
    @Inject(TeacherMutationsService)
    private readonly teacherMutations: TeacherMutationsService,
    @Inject(TeachingClassMutationsService)
    private readonly teachingClassMutations: TeachingClassMutationsService,
    @Inject(CollegeMutationsService)
    private readonly collegeMutations: CollegeMutationsService,
    @Inject(CollegesService) private readonly colleges: CollegesService,
    @Inject(ScoresService) private readonly scores: ScoresService,
    @Inject(OutboxConsumerService)
    private readonly consumer: OutboxConsumerService,
  ) {}

  async execute(reference: OutboxReference) {
    if (reference.datasource !== "default") throw new Error("导入事件来源无效");
    const event = await this.consumer.read(
      "import.confirm.requested",
      reference,
    );
    const batchId = event.payload.recordId;
    let outcome: "done" | "failed" | "skipped" = "skipped";
    try {
      const claim = await this.claim(batchId);
      if (claim) {
        const succeeded = await this.run(claim.batch, claim.actor);
        outcome = succeeded ? "done" : "failed";
      }
    } catch {
      // 驱动异常与隐私数据不进入任务、批次或队列错误。
      outcome = "failed";
    }
    if (outcome === "skipped") return { skipped: true };
    return this.settle(reference, event, batchId, outcome);
  }

  /** 抢占：锁定 importing 批次并启动任务；重复投递或终态批次直接跳过。 */
  private async claim(batchId: string) {
    const batch = await this.batches.byId(batchId);
    if (batch?.status !== "importing" || !batch.taskId) return null;
    const actor = await this.contexts.load(batch.identityId, "admin");
    const task = await this.tasks.checkpoint(batch.taskId);
    if (task.status === "cancelled" || task.status === "succeeded") return null;
    if (task.status === "queued")
      await this.tasks.transition(task.id, task.version, { action: "start" });
    return { batch, actor };
  }

  private async run(batch: ImportBatchRow, actor: IdentityContext) {
    const schoolId = batch.schoolId;
    if (!schoolId) throw new Error("导入批次缺少学校");
    const stored = await this.files.ownedById(
      batch.fileId,
      batch.identityId,
      batch.orgId,
      schoolId,
    );
    if (!stored) throw new Error("导入文件不存在或已过期");
    const preview = await parseImportWorkbook(
      await this.storage.read(stored.objectKey),
      stored.filename,
      batch.feature,
    );
    if (preview.invalid > 0 || preview.duplicate > 0)
      throw new Error("导入文件存在错误或重复行");
    const calendar = {
      academicYearId: batch.academicYearId ?? "",
      semesterId: batch.semesterId ?? "",
    };
    const createdIds: string[] = [];
    const createdIdentities: string[] = [];
    const failures: ImportFailure[] = [];
    let skippedCount = preview.invalid + preview.duplicate;
    const classByName = new Map<string, string>();
    const collegeByName = new Map<string, string>();
    if (batch.feature === "major") {
      const list = await this.colleges.list(
        "college",
        schoolId,
        { page: 1, pageSize: 100 },
        actor,
      );
      for (const item of list.items) collegeByName.set(item.name, item.id);
    }
    if (batch.feature === "student") {
      const classes = await this.classes.list(
        schoolId,
        { ...calendar, page: 1, pageSize: 100 },
        actor,
      );
      for (const item of classes.items)
        classByName.set(item.displayName, item.id);
    }
    for (const row of preview.rows.filter((item) => item.status === "valid")) {
      const values = row.values;
      try {
        const metadata = {
          traceId: randomUUID(),
          ip: "import",
          userAgent: "import",
        };
        let resultId: string;
        if (batch.feature === "student") {
          const className =
            values.班级显示名 ||
            `${values.入学年份 ?? ""}级(${values.班号 ?? ""})班`;
          const classId = classByName.get(className);
          if (!classId) throw new ApiException(90004);
          const birthday = new Date(values.出生日期 ?? "");
          if (Number.isNaN(birthday.getTime())) throw new ApiException(90001);
          const result = await this.studentMutations.create(
            schoolId,
            calendar,
            {
              studentNo: values.学号 ?? "",
              name: values.姓名 ?? "",
              gender: values.性别 === "男" || values.性别 === "1" ? 1 : 2,
              birthday: birthday.toISOString(),
              idType: values.证件类型 ?? "",
              idNo: values.证件号 ?? "",
              classId,
            },
            actor,
            metadata,
          );
          resultId = result.id;
        } else if (batch.feature === "class") {
          const result = await this.classMutations.create(
            schoolId,
            calendar,
            {
              stage: Number(values.学段),
              entryYear: Number(values.入学年份),
              classNo: Number(values.班号),
              name: values.名称 || null,
              collegeId: values.学院ID || null,
              majorId: values.专业ID || null,
              status: 1,
            },
            actor,
            metadata,
          );
          resultId = result.id;
        } else if (batch.feature === "college") {
          const sort = Number(values.排序 ?? "");
          const result = await this.collegeMutations.write(
            {
              kind: "college",
              action: "create",
              schoolId,
              input: {
                name: values.学院名称 ?? "",
                sort: Number.isFinite(sort) ? sort : 0,
              },
            },
            actor,
            metadata,
          );
          if (!result) throw new ApiException(90500);
          resultId = result.id;
        } else if (batch.feature === "major") {
          const collegeId = collegeByName.get(values.所属学院 ?? "");
          if (!collegeId) throw new ApiException(90004);
          const result = await this.collegeMutations.write(
            {
              kind: "major",
              action: "create",
              schoolId,
              input: {
                name: values.专业名称 ?? "",
                collegeId,
              },
            },
            actor,
            metadata,
          );
          if (!result) throw new ApiException(90500);
          resultId = result.id;
        } else if (batch.feature === "score") {
          // 成绩导入：按学号+姓名核对学生后复用全部校验（任教/算分/重复），
          // 原始成绩解析失败已在预览阶段标记 invalid，不会进入这里。
          const rawValue = Number(values.原始成绩 ?? "");
          if (!Number.isFinite(rawValue) || rawValue < 0)
            throw new ApiException(90001);
          const publishedText = values.是否发布 ?? "";
          const result = await this.scores.importRecordRow(
            schoolId,
            {
              studentNo: values.学号 ?? "",
              studentName: values.姓名 ?? "",
              academicYearId: calendar.academicYearId,
              semesterId: calendar.semesterId,
              sportItemCode: values.项目编码 ?? "",
              rawValue,
              published: publishedText === "是",
            },
            actor,
            metadata,
          );
          resultId = result.id;
        } else if (batch.feature === "teaching-class") {
          const result = await this.teachingClassMutations.create(
            schoolId,
            calendar,
            {
              name: values.教学班名称 ?? "",
              sportItemCode: values.运动项目 || null,
              status: 1,
            },
            actor,
            metadata,
          );
          resultId = result.id;
        } else {
          const result = await this.teacherMutations.create(
            schoolId,
            {
              account: {
                mode: "new",
                username: values.用户名 || `teacher_${values.手机号 ?? ""}`,
                realName: values.姓名 ?? "",
                phone: values.手机号,
              },
              name: values.姓名 ?? "",
              gender: values.性别 === "男" || values.性别 === "1" ? 1 : 2,
              phone: values.手机号,
              title: values.职务 || null,
            },
            actor,
            metadata,
          );
          resultId = result.teacherId;
          createdIdentities.push(result.memberId);
        }
        createdIds.push(resultId);
      } catch (error) {
        skippedCount += 1;
        failures.push({
          row: row.row,
          values,
          reason:
            error instanceof ApiException
              ? error.message
              : "写入失败，请检查该行数据",
        });
      }
    }
    const resultFileId =
      failures.length > 0
        ? (
            await this.storedFiles.storeGenerated(actor, schoolId, {
              filename: `${batch.feature}-失败行-${preview.filename.replace(/\.[^.]+$/, "")}.xlsx`,
              contentType:
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              buffer: await buildFailureWorkbook(preview.rows, failures),
            })
          ).id
        : null;
    await this.complete(batch, {
      createdIds:
        batch.feature === "student"
          ? { students: createdIds }
          : batch.feature === "class"
            ? { classes: createdIds }
            : batch.feature === "teaching-class"
              ? { teachingClasses: createdIds }
              : batch.feature === "college"
                ? { colleges: createdIds }
                : batch.feature === "major"
                  ? { majors: createdIds }
                  : batch.feature === "score"
                    ? { scoreRecords: createdIds }
                    : {
                        teacherProfiles: createdIds,
                        teacherIdentities: createdIdentities,
                      },
      createdCount: createdIds.length,
      skippedCount,
      resultFileId,
    });
    return true;
  }

  /** 业务写入完成：批次、任务、失败行文件与审计在同一个短事务里收敛。 */
  private complete(
    batch: ImportBatchRow,
    result: {
      createdIds: Record<string, string[]>;
      createdCount: number;
      skippedCount: number;
      resultFileId: string | null;
    },
  ) {
    if (!batch.taskId) throw new Error("导入任务引用缺失");
    const taskId = batch.taskId;
    return this.batches.transaction(async (tx) => {
      const task = await this.tasks.checkpoint(taskId, tx);
      if (task.status !== "running") throw new Error("导入任务状态不一致");
      const finished = await this.tasks.transition(
        task.id,
        task.version,
        {
          action: "finish",
          status: result.skippedCount > 0 ? "partial" : "succeeded",
          summary: {
            total: batch.total,
            processed: batch.total,
            succeeded: result.createdCount,
            failed: result.skippedCount,
            skipped: 0,
          },
        },
        tx,
      );
      if (result.resultFileId)
        await this.tasks.attachResultFile(
          task.id,
          finished.version,
          result.resultFileId,
          tx,
        );
      const saved = await this.batches.finish(tx, {
        id: batch.id,
        version: batch.version,
        status: "done",
        createdCount: result.createdCount,
        skippedCount: result.skippedCount,
        createdIds: result.createdIds,
        resultFileId: result.resultFileId,
        updatedBy: batch.identityId,
      });
      if (!saved) throw new Error("导入批次状态已变化");
      await this.audit(tx, batch, "import.confirm.succeeded", {
        createdCount: result.createdCount,
        skippedCount: result.skippedCount,
      });
    });
  }

  /** 终态收敛：失败时把任务与批次一起置为失败；消费回执保证重复投递幂等。 */
  private settle(
    reference: OutboxReference,
    event: OutboxEvent,
    batchId: string,
    outcome: "done" | "failed",
  ) {
    return this.consumer.consume(
      "default",
      "import.confirm.finish",
      event.topic,
      reference,
      async (tx) => {
        const batch = await this.batches.lockById(tx, batchId);
        if (batch?.status !== "importing") return { skipped: true };
        if (outcome === "done") return { done: true };
        if (batch.taskId) {
          const task = await this.tasks.checkpoint(batch.taskId, tx);
          if (task.status === "running" || task.status === "queued")
            await this.tasks.transition(
              task.id,
              task.version,
              { action: "fail" },
              tx,
            );
        }
        await this.batches.finish(tx, {
          id: batch.id,
          version: batch.version,
          status: "failed",
          createdCount: 0,
          skippedCount: batch.total,
          createdIds: {},
          resultFileId: null,
          updatedBy: batch.identityId,
        });
        await this.audit(tx, batch, "import.confirm.failed", {});
        return { failed: true };
      },
    );
  }

  private audit(
    tx: ImportTransaction,
    batch: ImportBatchRow,
    action: string,
    changes: Record<string, unknown>,
  ) {
    return this.batches.audit(tx, {
      id: randomUUID(),
      userId: null,
      identityId: batch.identityId,
      orgId: batch.orgId,
      schoolId: batch.schoolId,
      action,
      targetType: "import_batch",
      targetId: batch.id,
      changes: { feature: batch.feature, ...changes },
      ip: "import",
      userAgent: "import",
      traceId: randomUUID(),
      createdAt: new Date(),
    });
  }
}
