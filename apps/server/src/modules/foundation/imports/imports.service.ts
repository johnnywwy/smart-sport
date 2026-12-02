import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type ImportCapabilities,
  type ImportConfirm,
  type ImportFeature,
  type ImportPreview,
  importCapabilitiesSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { ObjectStorage } from "../../../infra/storage/object-storage.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import {
  ClassesService,
  ClassMutationsService,
} from "../../school/classes/index.js";
import { StudentMutationsService } from "../../school/students/index.js";
import { TeacherMutationsService } from "../../school/teachers/index.js";
import { TeachingClassMutationsService } from "../../school/teaching-classes/index.js";
import {
  FileAccessService,
  FilesRepository,
  FilesService,
} from "../files/index.js";
import { NumbersService } from "../numbers/index.js";
import { TaskExecutionService, TasksService } from "../tasks/index.js";
import { parseImportWorkbook } from "./excel-import.js";
import {
  buildFailureWorkbook,
  type ImportFailure,
} from "./import-failure-file.js";
import { importPermissionFor } from "./import-features.js";
import { ImportsRepository } from "./imports.repository.js";

@Injectable()
export class ImportsService {
  constructor(
    @Inject(FileAccessService) private readonly access: FileAccessService,
    @Inject(FilesRepository) private readonly files: FilesRepository,
    @Inject(FilesService) private readonly storedFiles: FilesService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
    @Inject(ImportsRepository) private readonly batches: ImportsRepository,
    @Inject(NumbersService) private readonly numbers: NumbersService,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(TaskExecutionService)
    private readonly taskExecution: TaskExecutionService,
    @Inject(ClassesService) private readonly classes: ClassesService,
    @Inject(StudentMutationsService)
    private readonly studentMutations: StudentMutationsService,
    @Inject(ClassMutationsService)
    private readonly classMutations: ClassMutationsService,
    @Inject(TeacherMutationsService)
    private readonly teacherMutations: TeacherMutationsService,
    @Inject(TeachingClassMutationsService)
    private readonly teachingClassMutations: TeachingClassMutationsService,
  ) {}

  /**
   * 列表页据此决定是否展示导入入口；与预览、确认使用同一份功能级权限映射。
   * 只返回布尔值，不泄漏范围外的任何信息。
   */
  async capabilities(
    actor: IdentityContext,
    feature: ImportFeature,
  ): Promise<ImportCapabilities> {
    return importCapabilitiesSchema.parse({
      canImport: actor.permissions.has(importPermissionFor[feature]),
    });
  }

  async preview(
    actor: IdentityContext,
    schoolId: string,
    feature: ImportFeature,
    fileId: string,
  ): Promise<ImportPreview> {
    if (!actor.permissions.has(importPermissionFor[feature]))
      throw new ApiException(11101);
    const { context } = await this.access.snapshot(actor, schoolId);
    const file = await this.files.ownedById(
      fileId.toLowerCase(),
      context.identityId,
      context.orgId,
      schoolId.toLowerCase(),
    );
    if (!file) throw new ApiException(90004);
    const buffer = await this.storage.read(file.objectKey);
    return parseImportWorkbook(buffer, file.filename, feature);
  }

  /**
   * 确认导入：先校验并解析，再在写业务数据前登记任务中心任务（queued→running），
   * 写入完成后把任务置为成功/部分成功并关联失败行文件。当前仍在请求内执行。
   */
  async confirm(
    actor: IdentityContext,
    schoolId: string,
    input: ImportConfirm,
  ) {
    const { context } = await this.access.snapshot(actor, schoolId);
    let handle: { id: string; version: number } | null = null;
    try {
      const result = await this.executeConfirm(
        actor,
        schoolId,
        input,
        async () => {
          const task = await this.tasks.create(actor, {
            type: "import",
            schoolId,
          });
          const started = await this.taskExecution.transition(
            task.id,
            task.version,
            { action: "start" },
          );
          handle = { id: task.id, version: started.version };
        },
      );
      if (handle) {
        const current: { id: string; version: number } = handle;
        const batch = await this.batches.owned(
          result.id,
          context.identityId,
          context.orgId,
        );
        if (batch) {
          const finished = await this.taskExecution.transition(
            current.id,
            current.version,
            {
              action: "finish",
              status: batch.skippedCount > 0 ? "partial" : "succeeded",
              summary: {
                total: batch.total,
                processed: batch.total,
                succeeded: batch.createdCount,
                failed: batch.skippedCount,
                skipped: 0,
              },
            },
          );
          if (result.resultFileId)
            await this.taskExecution.attachResultFile(
              current.id,
              finished.version,
              result.resultFileId,
            );
        }
      }
      return result;
    } catch (error) {
      if (handle) {
        const current: { id: string; version: number } = handle;
        await this.taskExecution
          .transition(current.id, current.version, { action: "fail" })
          .catch(() => undefined);
      }
      throw error;
    }
  }

  private async executeConfirm(
    actor: IdentityContext,
    schoolId: string,
    input: ImportConfirm,
    onStart?: () => Promise<void>,
  ) {
    if (!input.feature || !input.fileId)
      throw new ApiException(90001, {
        fields: { fileId: ["确认导入必须指定文件和类型"] },
      });
    if (input.version !== 0) throw new ApiException(90002);
    const feature = input.feature;
    const fileId = input.fileId;
    if (!actor.permissions.has(importPermissionFor[feature]))
      throw new ApiException(11101);
    const { context } = await this.access.snapshot(actor, schoolId);
    const file = await this.files.ownedById(
      fileId.toLowerCase(),
      context.identityId,
      context.orgId,
      schoolId.toLowerCase(),
    );
    if (!file) throw new ApiException(90004);
    const preview = parseImportWorkbook(
      await this.storage.read(file.objectKey),
      file.filename,
      feature,
    );
    if (preview.invalid > 0 || preview.duplicate > 0)
      throw new ApiException(90001, {
        fields: { rows: ["预览中存在错误或重复行，请修正后重新上传"] },
      });
    const createdIds: string[] = [];
    const createdIdentities: string[] = [];
    const failures: ImportFailure[] = [];
    let skippedCount = preview.invalid + preview.duplicate;
    if (feature !== "teacher" && (!input.academicYearId || !input.semesterId))
      throw new ApiException(90001, {
        fields: { academicYearId: ["导入必须指定学年和学期"] },
      });
    const calendar: ClassCalendarQuery = {
      academicYearId: input.academicYearId ?? "",
      semesterId: input.semesterId ?? "",
    };
    await onStart?.();
    const classByName = new Map<string, string>();
    if (feature === "student") {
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
        if (feature === "student") {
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
        } else if (feature === "class") {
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
        } else if (feature === "teaching-class") {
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
              filename: `${feature}-失败行-${preview.filename.replace(/\.[^.]+$/, "")}.xlsx`,
              contentType:
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              buffer: buildFailureWorkbook(preview.rows, failures),
            })
          ).id
        : null;
    return this.batches.transaction(async (tx) => {
      const now = new Date();
      const row = await this.batches.create(
        {
          id: v7(),
          no: await this.numbers.next("import", tx),
          identityId: context.identityId,
          orgId: context.orgId,
          schoolId: schoolId.toLowerCase(),
          academicYearId:
            feature === "teacher" ? null : calendar.academicYearId,
          semesterId: feature === "teacher" ? null : calendar.semesterId,
          feature,
          fileId: file.id,
          status: "done",
          total: preview.total,
          createdCount: createdIds.length,
          updatedCount: 0,
          skippedCount,
          resultFileId,
          createdIds:
            feature === "student"
              ? { students: createdIds }
              : feature === "class"
                ? { classes: createdIds }
                : feature === "teaching-class"
                  ? { teachingClasses: createdIds }
                  : {
                      teacherProfiles: createdIds,
                      teacherIdentities: createdIdentities,
                    },
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          confirmedBy: context.identityId,
          confirmedAt: now,
          createdBy: context.identityId,
          updatedBy: context.identityId,
        },
        tx,
      );
      return {
        id: row.id,
        version: row.version,
        failedCount: skippedCount,
        resultFileId,
      };
    });
  }
}
