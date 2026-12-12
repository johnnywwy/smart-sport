import { Inject, Injectable } from "@nestjs/common";
import {
  type ExportRequest,
  exportRequestSchema,
  type OutboxReference,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { AgentGrantOverviewService } from "../../platform/agent-grant-overview/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { SubscriptionStateService } from "../../platform/subscription/index.js";
import { ClassesService } from "../../school/classes/index.js";
import { CollegesService } from "../../school/colleges/index.js";
import { RopePkService } from "../../school/rope/index.js";
import { ScoresService } from "../../school/scores/index.js";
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

const overviewStatusLabel = (status: string) =>
  ({ active: "生效中", expired: "已过期", revoked: "已收回" })[status] ??
  status;
const formatOverviewDateTime = (value: string) =>
  new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
const formatOverviewDate = (value: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
const overviewFeatureLabels: Record<string, string> = {
  class: "班级管理",
  "teaching-class": "教学班",
  student: "学生管理",
  teacher: "教师管理",
};
const overviewActionLabels: Record<string, string> = {
  view: "查看",
  create: "新增",
  update: "编辑",
  import: "导入",
  export: "导出",
};
function overviewPermissionSummary(permissions: readonly string[]) {
  if (permissions.length === 0) return "暂无授权动作";
  const groups = new Map<string, string[]>();
  for (const code of permissions) {
    const [, feature, action] = code.split(":");
    const featureName = overviewFeatureLabels[feature ?? ""] ?? feature ?? code;
    const actionName = overviewActionLabels[action ?? ""] ?? action ?? code;
    groups.set(featureName, [...(groups.get(featureName) ?? []), actionName]);
  }
  return [...groups.entries()]
    .map(([feature, actions]) => `${feature}：${actions.join("、")}`)
    .join("；");
}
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
    @Inject(CollegesService) private readonly colleges: CollegesService,
    @Inject(ScoresService) private readonly scores: ScoresService,
    @Inject(AgentGrantOverviewService)
    private readonly overview: AgentGrantOverviewService,
    @Inject(RopePkService) private readonly ropePk: RopePkService,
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
    const platformExport = input.feature === "agent-grant-overview";
    if (platformExport) {
      if (
        request.schoolId !== null ||
        actor.identityType !== "company" ||
        !actor.permissions.has("platform:grant:view") ||
        !actor.permissions.has(definition.permission)
      )
        throw new Error("平台导出权限已变化");
    } else {
      if (!request.schoolId) throw new Error("单校导出缺少学校归属");
      await this.subscriptions.requireOperation(
        request.schoolId,
        "school",
        "export",
        actor,
      );
    }
    const { sheetName, headers, rows } = await this.loadRows(
      actor,
      request.schoolId,
      input,
      request.includeSensitive,
    );
    const task = await this.tasks.checkpoint(request.taskId);
    const buffer = await buildExportWorkbook({
      sheetName,
      watermark: [
        `导出身份：${actor.identityId}`,
        `导出组织：${actor.orgId}`,
        `范围：${platformExport ? "平台授权总览" : request.schoolId?.toLowerCase()}`,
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
    schoolId: string | null,
    input: ExportRequest,
    includeSensitive: boolean,
  ): Promise<{
    sheetName: string;
    headers: string[];
    rows: ExportCell[][];
  }> {
    switch (input.feature) {
      case "agent-grant-overview": {
        const source = await this.overview.exportRows(actor, input.query);
        return {
          sheetName: "代理商授权总览",
          headers: [
            "学校",
            "代理商",
            "可以做的事",
            "生效时间",
            "有效期至",
            "状态",
            "收回原因",
          ],
          rows: source.map((row) => [
            row.schoolName,
            row.agentName,
            overviewPermissionSummary(row.permissions),
            formatOverviewDateTime(row.validFrom),
            formatOverviewDate(row.validTo),
            overviewStatusLabel(row.status),
            row.revokeReason ?? "",
          ]),
        };
      }
      case "student": {
        const source = await this.students.exportRows(
          schoolId as string,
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
            schoolId as string,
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
          schoolId as string,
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
      case "college": {
        const source = await this.collectPages<{
          id: string;
          name: string;
          sort: number;
        }>(
          (page) =>
            this.colleges.list(
              "college",
              schoolId as string,
              {
                ...input.query,
                page,
                pageSize: 100,
              },
              actor,
            ) as Promise<{
              items: { id: string; name: string; sort: number }[];
              total: number;
              page: number;
              pageSize: number;
            }>,
        );
        return {
          sheetName: "学院",
          headers: ["学院名称", "排序", "状态"],
          rows: source.map((row) => [row.name, row.sort, activeLabel(1)]),
        };
      }
      case "major": {
        const source = await this.collectPages<{
          id: string;
          name: string;
          collegeName: string;
        }>(
          (page) =>
            this.colleges.list(
              "major",
              schoolId as string,
              {
                ...input.query,
                page,
                pageSize: 100,
              },
              actor,
            ) as Promise<{
              items: { id: string; name: string; collegeName: string }[];
              total: number;
              page: number;
              pageSize: number;
            }>,
        );
        return {
          sheetName: "专业",
          headers: ["专业名称", "所属学院"],
          rows: source.map((row) => [row.name, row.collegeName]),
        };
      }
      case "score": {
        const source = await this.collectPages((page) =>
          this.scores.listRecords(
            schoolId as string,
            {
              page,
              pageSize: 100,
              academicYearId: input.query.academicYearId,
              ...(input.query.keyword !== undefined
                ? { keyword: input.query.keyword }
                : {}),
              ...(input.query.semesterId !== undefined
                ? { semesterId: input.query.semesterId }
                : {}),
              ...(input.query.classKind !== undefined
                ? { classKind: input.query.classKind }
                : {}),
              ...(input.query.classId !== undefined
                ? { classId: input.query.classId }
                : {}),
              ...(input.query.sportItemCode !== undefined
                ? { sportItemCode: input.query.sportItemCode }
                : {}),
              ...(input.query.published !== undefined
                ? { published: input.query.published }
                : {}),
            },
            actor,
          ),
        );
        return {
          sheetName: "成绩",
          headers: [
            "学号",
            "姓名",
            "班级",
            "项目编码",
            "项目名称",
            "原始成绩",
            "单位",
            "得分",
            "等级",
            "发布状态",
            "录入时间",
          ],
          rows: source.map((row) => [
            row.studentNo,
            row.studentName,
            row.className,
            row.sportItemCode,
            row.sportItemName,
            row.rawValue,
            row.unit,
            row.score ?? "",
            row.level ?? "",
            row.published ? "已发布" : "未发布",
            row.createdAt,
          ]),
        };
      }
      case "teaching-class": {
        const source = await this.collectPages((page) =>
          this.teachingClasses.list(
            schoolId as string,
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
      case "rope-pk-report": {
        // T-240 战报导出：只取 PK 房聚合行（校名/班级展示名/计数/胜方），
        // 参赛归属与订阅在 RopePkService.reportRows 内重新校验，不含学生明细。
        const { room, rows } = await this.ropePk.reportRows(
          input.query.roomId,
          actor,
        );
        return {
          sheetName: "跳绳连麦战报",
          headers: [
            "名次",
            "学校",
            "班级",
            "红/蓝方",
            "参测人数",
            "总次数",
            "人均次数",
            "是否胜方",
            "房间状态",
          ],
          rows: rows.map((row, index) => {
            const score =
              room.scoringMode === "total_jumps"
                ? row.totalJumps
                : row.avgJumps;
            const rank =
              rows.filter(
                (other) =>
                  (room.scoringMode === "total_jumps"
                    ? other.totalJumps
                    : other.avgJumps) > score,
              ).length + 1;
            return [
              rank,
              row.schoolName,
              row.classDisplayName,
              row.side === "red" ? "红方" : "蓝方",
              row.participantCount,
              row.totalJumps,
              row.avgJumps,
              row.isWinner ? "是" : "否",
              room.status,
              index,
            ].slice(0, 9);
          }),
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
