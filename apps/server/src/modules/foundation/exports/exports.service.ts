import { Inject, Injectable } from "@nestjs/common";
import {
  type ExportOptions,
  type ExportRequest,
  type ExportResult,
  exportOptionsSchema,
  exportResultSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { SubscriptionStateService } from "../../platform/subscription/index.js";
import { ClassesService } from "../../school/classes/index.js";
import { StudentsService } from "../../school/students/index.js";
import { TeachersService } from "../../school/teachers/index.js";
import { TeachingClassesService } from "../../school/teaching-classes/index.js";
import { FilesService } from "../files/index.js";
import { TaskExecutionService, TasksService } from "../tasks/index.js";
import { buildExportWorkbook, type ExportCell } from "./excel-export.js";
import {
  type ExportFeatureCode,
  exportFeatureDefinitions,
} from "./export-features.js";
import { ExportsRepository } from "./exports.repository.js";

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

@Injectable()
export class ExportsService {
  constructor(
    @Inject(StudentsService) private readonly students: StudentsService,
    @Inject(ClassesService) private readonly classes: ClassesService,
    @Inject(TeachersService) private readonly teachers: TeachersService,
    @Inject(TeachingClassesService)
    private readonly teachingClasses: TeachingClassesService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(TaskExecutionService)
    private readonly taskExecution: TaskExecutionService,
    @Inject(SubscriptionStateService)
    private readonly subscriptions: SubscriptionStateService,
    @Inject(ExportsRepository) private readonly repository: ExportsRepository,
  ) {}

  /** 列表页据此显示导出入口；两个能力彼此独立，都只返回布尔值。 */
  options(actor: IdentityContext, feature: ExportFeatureCode): ExportOptions {
    const definition = exportFeatureDefinitions[feature];
    return exportOptionsSchema.parse({
      canExport: actor.permissions.has(definition.permission),
      canViewSensitive:
        definition.sensitivePermission !== null &&
        actor.permissions.has(definition.sensitivePermission),
    });
  }

  async create(
    actor: IdentityContext,
    schoolId: string,
    input: ExportRequest,
  ): Promise<ExportResult> {
    const definition = exportFeatureDefinitions[input.feature];
    if (!actor.permissions.has(definition.permission))
      throw new ApiException(11101);
    const includeSensitive =
      "includeSensitive" in input && input.includeSensitive === true;
    if (
      includeSensitive &&
      (definition.sensitivePermission === null ||
        !actor.permissions.has(definition.sensitivePermission))
    )
      throw new ApiException(11101);
    await this.subscriptions.requireOperation(
      schoolId,
      "school",
      "export",
      actor,
    );
    const task = await this.tasks.create(actor, { type: "export", schoolId });
    const started = await this.taskExecution.transition(task.id, task.version, {
      action: "start",
    });
    try {
      const { sheetName, headers, rows } = await this.loadRows(
        actor,
        schoolId,
        input,
        includeSensitive,
      );
      const buffer = buildExportWorkbook({
        sheetName,
        watermark: [
          `导出身份：${actor.identityId}`,
          `导出组织：${actor.orgId}`,
          `学校：${schoolId.toLowerCase()}`,
          `导出时间：${new Date().toISOString()}`,
          `数据条数：${rows.length}`,
        ],
        note: includeSensitive
          ? "本文件含明文敏感信息，仅限授权人员使用"
          : "本文件敏感字段已脱敏",
        headers,
        rows,
      });
      const stored = await this.files.storeGenerated(actor, schoolId, {
        filename: `${definition.label}-导出-${task.no}.xlsx`,
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer,
        purpose: "export",
      });
      const finished = await this.taskExecution.transition(
        started.id,
        started.version,
        {
          action: "finish",
          status: "succeeded",
          summary: {
            total: rows.length,
            processed: rows.length,
            succeeded: rows.length,
            failed: 0,
            skipped: 0,
          },
        },
      );
      const attached = await this.taskExecution.attachResultFile(
        finished.id,
        finished.version,
        stored.id,
      );
      await this.repository.transaction((tx) =>
        this.repository.audit(tx, {
          id: v7(),
          userId: actor.userId,
          identityId: actor.identityId,
          orgId: actor.orgId,
          schoolId: schoolId.toLowerCase(),
          action: "export.create",
          targetType: `export_${input.feature}`,
          targetId: task.id,
          changes: {
            feature: input.feature,
            rowCount: rows.length,
            includeSensitive,
            fileId: stored.id,
          },
          ip: "export",
          userAgent: "export",
          traceId: v7(),
          createdAt: new Date(),
        }),
      );
      return exportResultSchema.parse({
        task: attached,
        fileId: stored.id,
        rowCount: rows.length,
      });
    } catch (error) {
      await this.taskExecution
        .transition(started.id, started.version, { action: "fail" })
        .catch(() => undefined);
      throw error;
    }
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
}
