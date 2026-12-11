import { Inject, Injectable } from "@nestjs/common";
import { TenantService } from "../../../infra/tenant/index.js";
import { ParamsService } from "../../platform/params/index.js";
import {
  RetentionRepository,
  type RetentionTransaction,
  type SoftDeletedTable,
} from "./retention.repository.js";

export type RetentionResult = {
  public: {
    auditLogs: number;
    loginLogs: number;
    handledTodos: number;
    readNotifications: number;
    publishedOutboxEvents: number;
    softDeletedPublicRows: number;
  };
  schools: number;
  schoolRows: number;
  failedSchools: string[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const batchSize = 200;
const maxBatchesPerTable = 50;

/**
 * 数据保留清理（spec 12 第 5 节）：审计/登录日志保留 12 个月，
 * 已处理待办 1 年，已读消息 6 个月，已投递事件 7 天，回收站按系统参数天数。
 * 导出/导入文件过期已由文件清理任务负责，此处不重复处理对象存储。
 * 每类删除在同事务写 `retention.purged` 审计；单校失败不阻断其余学校。
 */
@Injectable()
export class RetentionService {
  constructor(
    @Inject(RetentionRepository)
    private readonly repository: RetentionRepository,
    @Inject(ParamsService) private readonly params: ParamsService,
    @Inject(TenantService) private readonly tenants: TenantService,
  ) {}

  private async cutoffs(now: Date) {
    const recycleDays = await this.params.get("recycle.retention_days");
    const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
    return {
      auditBefore: ago(365),
      loginBefore: ago(365),
      todoBefore: ago(365),
      notificationBefore: ago(183),
      outboxBefore: ago(7),
      recycleBefore: ago(recycleDays),
      recycleDays,
    };
  }

  async reconcile(now = new Date()): Promise<RetentionResult> {
    const cutoff = await this.cutoffs(now);
    const pub = await this.repository.transaction(async (tx) => {
      let total = {
        auditLogs: 0,
        loginLogs: 0,
        handledTodos: 0,
        readNotifications: 0,
        publishedOutboxEvents: 0,
        softDeletedPublicRows: 0,
      };
      for (let batch = 0; batch < maxBatchesPerTable; batch += 1) {
        const counts = await this.repository.purgePublic(tx, cutoff, batchSize);
        total = {
          auditLogs: total.auditLogs + counts.auditLogs,
          loginLogs: total.loginLogs + counts.loginLogs,
          handledTodos: total.handledTodos + counts.handledTodos,
          readNotifications: total.readNotifications + counts.readNotifications,
          publishedOutboxEvents:
            total.publishedOutboxEvents + counts.publishedOutboxEvents,
          softDeletedPublicRows:
            total.softDeletedPublicRows + counts.softDeletedPublicRows,
        };
        const sum = Object.values(counts).reduce((a, b) => a + b, 0);
        if (sum === 0) break;
        if (batch === maxBatchesPerTable - 1) break;
      }
      const purged =
        total.auditLogs +
        total.loginLogs +
        total.handledTodos +
        total.readNotifications +
        total.publishedOutboxEvents +
        total.softDeletedPublicRows;
      if (purged > 0) await this.audit(tx, null, total, cutoff.recycleDays);
      return total;
    });

    const schoolIds = await this.repository.activeSchoolIds();
    let schoolRows = 0;
    const failedSchools: string[] = [];
    for (const schoolId of schoolIds) {
      try {
        schoolRows += await this.purgeSchool(schoolId, cutoff.recycleBefore);
      } catch {
        failedSchools.push(schoolId);
      }
    }
    return {
      public: pub,
      schools: schoolIds.length,
      schoolRows,
      failedSchools,
    };
  }

  /** 学校库软删除行按引用顺序硬删：先子后父，避免外键阻断。 */
  private async purgeSchool(schoolId: string, before: Date) {
    const school = await this.tenants.forSchool(schoolId);
    const ordered: { name: string; table: SoftDeletedTable }[] = [
      {
        name: "teaching_class_students",
        table: school.t.teachingClassStudents,
      },
      { name: "student_enrollments", table: school.t.studentEnrollments },
      { name: "teacher_assignments", table: school.t.teacherAssignments },
      { name: "students", table: school.t.students },
      { name: "teacher_profiles", table: school.t.teacherProfiles },
      { name: "teaching_classes", table: school.t.teachingClasses },
      { name: "classes", table: school.t.classes },
      { name: "majors", table: school.t.majors },
      { name: "colleges", table: school.t.colleges },
    ];
    let purged = 0;
    const perTable: Record<string, number> = {};
    for (const { name, table } of ordered) {
      let count = 0;
      for (let batch = 0; batch < maxBatchesPerTable; batch += 1) {
        const n = await this.repository.purgeSchoolTable(
          school.db,
          table,
          before,
          batchSize,
        );
        count += n;
        if (n < batchSize) break;
      }
      if (count > 0) perTable[name] = count;
      purged += count;
    }
    if (purged > 0) {
      // 学校库审计写回公开库：用平台事务登记（当前数据源为公开库）。
      await this.repository.transaction(async (tx) => {
        await this.audit(tx, schoolId, perTable, 0);
      });
    }
    return purged;
  }

  private audit(
    tx: RetentionTransaction,
    schoolId: string | null,
    changes: Record<string, number>,
    recycleDays: number,
  ) {
    return this.repository.audit(tx, {
      identityId: null,
      schoolId,
      action: "retention.purged",
      targetType: "retention",
      targetId: null,
      changes: recycleDays ? { ...changes, recycleDays } : changes,
      createdAt: new Date(),
    });
  }
}
