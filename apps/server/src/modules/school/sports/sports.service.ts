import { Inject, Injectable } from "@nestjs/common";
import {
  type CreateSportTask,
  createSportTaskResultSchema,
  deleteSportTaskSchema,
  guardianTodaySchema,
  sportItemSchema,
  sportItemsSchema,
  sportSubmissionListSchema,
  sportTaskClassOptionsSchema,
  sportTaskDetailSchema,
  sportTaskListSchema,
  studentTodayTasksSchema,
  submitSportRecordResultSchema,
  type UpdateSportTask,
  updateSportTaskResultSchema,
  weekSportDaysSchema,
} from "@smart-sport/contracts";
import { shanghaiDate } from "@smart-sport/domain";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import {
  GuardianLinksRepository,
  MobileLoginRepository,
} from "../../platform/mobile/index.js";
import { SportsRepository } from "./sports.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };
const BUSINESS_ERRORS = [90301];

/** 上海时区本周起止（周一 00:00 至下周一 00:00）。 */
function shanghaiWeekRange(now = new Date()): { start: Date; end: Date } {
  const today = shanghaiDate(now); // YYYY-MM-DD
  const parts = today.split("-").map(Number);
  const y = parts[0] ?? 1970;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const base = new Date(Date.UTC(y, m - 1, d));
  const weekday = base.getUTCDay(); // 0 周日
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const monday = new Date(base.getTime() + mondayOffset * 86400000);
  return {
    start: new Date(monday.getTime() - 8 * 3600000),
    end: new Date(monday.getTime() + 7 * 86400000 - 8 * 3600000),
  };
}

/**
 * 运动任务服务（T-221，spec 18）。
 * 教师布置/查看：只認本人發布的任務，且目標班級必須是本人任教班級（任課關係
 * 實時查詢），非任教返回 404。功能權限 sport-task 作閘門（無 403），
 * 範圍外 404，不借用 view 範圍推斷布置權限。
 * 學生提交：只認本人學生行（學校庫），只能提交下發到本人班級且未截止的任務，
 * 幂等鍵去重；家長只讀已綁定孩子的今日情況，不傳學生 ID 偽造。
 */
@Injectable()
export class SportsService {
  constructor(
    @Inject(SportsRepository) private readonly repository: SportsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(MobileLoginRepository)
    private readonly logins: MobileLoginRepository,
    @Inject(GuardianLinksRepository)
    private readonly links: GuardianLinksRepository,
  ) {}

  async items(actor: IdentityContext) {
    void actor;
    const rows = await this.repository.allSportItems();
    return sportItemsSchema.parse(rows.map((r) => sportItemSchema.parse(r)));
  }

  async classOptions(
    schoolId: string,
    calendar: { academicYearId: string; semesterId: string },
    actor: IdentityContext,
  ) {
    this.requireTeacher(actor, "school:sport-task:view");
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const rows = await this.repository.teachingClasses(
      school,
      actor.identityId,
      actor.userId,
      calendar.academicYearId,
      calendar.semesterId,
    );
    return sportTaskClassOptionsSchema.parse(rows);
  }

  async create(
    schoolId: string,
    input: CreateSportTask,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireTeacher(actor, "school:sport-task:create");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    const item = await this.repository.enabledSportItem(
      sid,
      input.sportItemCode,
    );
    if (!item) throw new ApiException(90004);
    const taught = await this.repository.teachingClasses(
      school,
      actor.identityId,
      actor.userId,
      input.academicYearId,
      input.semesterId,
    );
    const taughtKeys = new Set(
      taught.map((c) => `${c.classKind}:${c.classId.toLowerCase()}`),
    );
    for (const target of input.targets) {
      if (
        !taughtKeys.has(`${target.classKind}:${target.classId.toLowerCase()}`)
      )
        throw new ApiException(20504);
    }
    const deadline = new Date(input.deadline);
    if (deadline.getTime() <= Date.now()) throw new ApiException(90001);

    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const taskId = v7();
      const task = await this.repository.insertTask(tx, school, {
        id: taskId,
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        sportItemCode: input.sportItemCode,
        requirementType: input.requirementType,
        requirementValue: input.requirementValue,
        label: input.label ?? null,
        deadline,
        status: "active",
        creatorIdentityId: actor.identityId,
        creatorName: null,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      });
      if (!task) throw new ApiException(90500);
      const countByKey = new Map(
        taught.map((c) => [
          `${c.classKind}:${c.classId.toLowerCase()}`,
          c.studentCount,
        ]),
      );
      const deliveries = await this.repository.insertDeliveries(
        tx,
        school,
        input.targets.map((target) => ({
          id: v7(),
          taskId,
          classKind: target.classKind,
          classId: target.classId.toLowerCase(),
          expectedCount:
            countByKey.get(
              `${target.classKind}:${target.classId.toLowerCase()}`,
            ) ?? 0,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        })),
      );
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "sport-task.create",
        targetType: "sport_task",
        targetId: taskId,
        changes: {
          sportItemCode: input.sportItemCode,
          requirementType: input.requirementType,
          requirementValue: input.requirementValue,
          deadline: deadline.toISOString(),
          targets: input.targets.length,
        },
        ...metadata,
        createdAt: new Date(),
      });
      const names = new Map(
        taught.map((c) => [`${c.classKind}:${c.classId}`, c.className]),
      );
      return createSportTaskResultSchema.parse({
        id: task.id,
        version: task.version,
        deliveries: deliveries.map((d) => ({
          id: d.id,
          classKind: d.classKind,
          classId: d.classId,
          className: names.get(`${d.classKind}:${d.classId}`) ?? d.classId,
          expectedCount: d.expectedCount,
          submittedCount: 0,
          completedCount: 0,
        })),
      });
    });
  }

  async listMine(
    schoolId: string,
    query: {
      page: number;
      pageSize: number;
      keyword?: string;
      status?: "active" | "closed";
      academicYearId?: string;
      semesterId?: string;
    },
    actor: IdentityContext,
  ) {
    this.requireTeacher(actor, "school:sport-task:view");
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const { total, rows } = await this.repository.listOwned(
      school,
      actor.identityId,
      query,
    );
    const deliveries = await this.repository.deliveriesFor(
      school,
      rows.map((r) => r.id),
    );
    const itemNames = await this.repository.sportItemNames(
      rows.map((r) => r.sportItemCode),
    );
    const items = await Promise.all(
      rows.map(async (row) => {
        const mine = deliveries.filter((d) => d.taskId === row.id);
        const progress = await this.repository.progressByDelivery(
          school,
          mine.map((d) => d.deliveryId),
          row.requirementValue,
        );
        return {
          id: row.id,
          academicYearId: row.academicYearId,
          semesterId: row.semesterId,
          sportItemCode: row.sportItemCode,
          sportItemName: itemNames.get(row.sportItemCode) ?? row.sportItemCode,
          requirementType: row.requirementType,
          requirementValue: row.requirementValue,
          label: row.label,
          deadline: row.deadline.toISOString(),
          status: row.status,
          createdBy: {
            identityId: row.creatorIdentityId,
            name: row.creatorName,
          },
          createdAt: row.createdAt.toISOString(),
          version: row.version,
          deliveries: mine.map((d) => ({
            id: d.deliveryId,
            classKind: d.classKind,
            classId: d.classId,
            className: d.className,
            expectedCount: d.expectedCount,
            submittedCount: progress.get(d.deliveryId)?.submittedCount ?? 0,
            completedCount: progress.get(d.deliveryId)?.completedCount ?? 0,
          })),
          allowedActions: ["update" as const, "delete" as const],
        };
      }),
    );
    return sportTaskListSchema.parse({
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  async detail(schoolId: string, taskId: string, actor: IdentityContext) {
    this.requireTeacher(actor, "school:sport-task:view");
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const task = await this.repository.findOwnedTask(
      school,
      taskId.toLowerCase(),
      actor.identityId,
    );
    if (!task) throw new ApiException(90004);
    const deliveries = await this.repository.deliveriesFor(school, [task.id]);
    const progress = await this.repository.progressByDelivery(
      school,
      deliveries.map((d) => d.deliveryId),
      task.requirementValue,
    );
    const students = await this.repository.taskStudents(
      school,
      task.id,
      deliveries,
    );
    return sportTaskDetailSchema.parse({
      id: task.id,
      academicYearId: task.academicYearId,
      semesterId: task.semesterId,
      sportItemCode: task.sportItemCode,
      sportItemName:
        (await this.repository.sportItemNames([task.sportItemCode])).get(
          task.sportItemCode,
        ) ?? task.sportItemCode,
      requirementType: task.requirementType,
      requirementValue: task.requirementValue,
      label: task.label,
      deadline: task.deadline.toISOString(),
      status: task.status,
      createdBy: { identityId: task.creatorIdentityId, name: task.creatorName },
      createdAt: task.createdAt.toISOString(),
      version: task.version,
      deliveries: deliveries.map((d) => ({
        id: d.deliveryId,
        classKind: d.classKind,
        classId: d.classId,
        className: d.className,
        expectedCount: d.expectedCount,
        submittedCount: progress.get(d.deliveryId)?.submittedCount ?? 0,
        completedCount: progress.get(d.deliveryId)?.completedCount ?? 0,
      })),
      students,
    });
  }

  async update(
    schoolId: string,
    taskId: string,
    input: UpdateSportTask,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireTeacher(actor, "school:sport-task:update");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const target = await this.repository.lockOwnedTask(
        tx,
        school,
        taskId.toLowerCase(),
        actor.identityId,
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== input.version) throw new ApiException(90002);
      const deadline = input.deadline ? new Date(input.deadline) : undefined;
      if (deadline && deadline.getTime() <= Date.now())
        throw new ApiException(90001);
      const updated = await this.repository.updateTask(
        tx,
        school,
        target.id,
        input.version,
        actor.userId,
        {
          ...(input.requirementValue !== undefined
            ? { requirementValue: input.requirementValue }
            : {}),
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(deadline ? { deadline } : {}),
          ...(input.status ? { status: input.status } : {}),
        },
      );
      if (!updated) throw new ApiException(90002);
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "sport-task.update",
        targetType: "sport_task",
        targetId: updated.id,
        changes: {
          before: {
            requirementValue: target.requirementValue,
            label: target.label,
            deadline: target.deadline.toISOString(),
            status: target.status,
          },
          after: {
            requirementValue: updated.requirementValue,
            label: updated.label,
            deadline: updated.deadline.toISOString(),
            status: updated.status,
          },
        },
        ...metadata,
        createdAt: new Date(),
      });
      return updateSportTaskResultSchema.parse({
        id: updated.id,
        version: updated.version,
      });
    });
  }

  async remove(
    schoolId: string,
    taskId: string,
    version: number,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireTeacher(actor, "school:sport-task:delete");
    const sid = schoolId.toLowerCase();
    const parsed = deleteSportTaskSchema.parse({ version });
    const school = await this.tenants.forSchool(sid);
    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const target = await this.repository.lockOwnedTask(
        tx,
        school,
        taskId.toLowerCase(),
        actor.identityId,
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== parsed.version) throw new ApiException(90002);
      const deleted = await this.repository.softDeleteTask(
        tx,
        school,
        target.id,
        parsed.version,
        actor.userId,
      );
      if (!deleted) throw new ApiException(90002);
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "sport-task.delete",
        targetType: "sport_task",
        targetId: deleted.id,
        changes: { sportItemCode: target.sportItemCode },
        ...metadata,
        createdAt: new Date(),
      });
      return updateSportTaskResultSchema.parse({
        id: deleted.id,
        version: deleted.version,
      });
    });
  }

  async studentToday(schoolId: string, actor: IdentityContext) {
    const student = await this.requireStudentRow(schoolId, actor);
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const deliveries = await this.repository.deliveriesForStudent(
      school,
      student.id,
      student.classId,
    );
    const now = new Date();
    const items = await Promise.all(
      deliveries.map(async (d) => {
        const submitted = await this.repository.studentCumulative(
          school,
          student.id,
          d.deliveryId,
        );
        const open =
          d.status === "active" && d.deadline.getTime() > now.getTime();
        return {
          deliveryId: d.deliveryId,
          taskId: d.taskId,
          sportItemCode: d.sportItemCode,
          sportItemName: d.sportItemName,
          requirementType: d.requirementType,
          requirementValue: d.requirementValue,
          label: d.label,
          deadline: d.deadline.toISOString(),
          classKind: d.classKind,
          className: d.className,
          submittedValue: submitted,
          completed: submitted >= d.requirementValue,
          canSubmit: open,
        };
      }),
    );
    const { start, end } = shanghaiWeekRange(now);
    const weekSportDays = await this.repository.weekDays(
      school,
      student.id,
      start,
      end,
    );
    return studentTodayTasksSchema.parse({ items, weekSportDays });
  }

  async submit(
    schoolId: string,
    deliveryId: string,
    value: number,
    idempotencyKey: string,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const sid = schoolId.toLowerCase();
    const student = await this.requireStudentRow(sid, actor);
    const school = await this.tenants.forSchool(sid);
    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const prior = await this.repository.findByStudentKey(
        tx,
        school,
        student.id,
        idempotencyKey,
      );
      if (prior) {
        const cumulative = await this.cumulativeInTx(
          tx,
          school,
          student.id,
          prior.deliveryId,
        );
        const delivery = (
          await this.repository.deliveriesFor(school, [prior.taskId])
        )[0];
        return submitSportRecordResultSchema.parse({
          id: prior.id,
          cumulativeValue: cumulative,
          completed: delivery ? cumulative >= delivery.requirementValue : false,
        });
      }
      const deliveries = await this.repository.deliveriesForStudent(
        school,
        student.id,
        student.classId,
      );
      const target = deliveries.find(
        (d) => d.deliveryId === deliveryId.toLowerCase(),
      );
      if (!target) throw new ApiException(90004);
      const now = new Date();
      if (target.status !== "active") throw new ApiException(20502);
      if (target.deadline.getTime() <= now.getTime())
        throw new ApiException(20501);
      const inserted = await this.repository.insertSubmission(tx, school, {
        id: v7(),
        taskId: target.taskId,
        deliveryId: target.deliveryId,
        studentId: student.id,
        value,
        idempotencyKey,
        submittedAt: now,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      });
      if (!inserted) throw new ApiException(90500);
      const cumulative = await this.cumulativeInTx(
        tx,
        school,
        student.id,
        target.deliveryId,
      );
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "sport-submission.create",
        targetType: "sport_submission",
        targetId: inserted.id,
        changes: {
          taskId: target.taskId,
          deliveryId: target.deliveryId,
          value,
          cumulativeValue: cumulative,
        },
        ...metadata,
        createdAt: now,
      });
      return submitSportRecordResultSchema.parse({
        id: inserted.id,
        cumulativeValue: cumulative,
        completed: cumulative >= target.requirementValue,
      });
    });
  }

  private async cumulativeInTx(
    tx: Parameters<Parameters<typeof this.repository.transactionFor>[1]>[0],
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    studentId: string,
    deliveryId: string,
  ) {
    return this.repository.cumulativeInTx(
      tx as never,
      school,
      studentId,
      deliveryId,
    );
  }

  async studentRecords(
    schoolId: string,
    page: number,
    pageSize: number,
    actor: IdentityContext,
  ) {
    const student = await this.requireStudentRow(schoolId, actor);
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const result = await this.repository.studentSubmissions(
      school,
      student.id,
      page,
      pageSize,
    );
    return sportSubmissionListSchema.parse({
      total: result.total,
      page,
      pageSize,
      items: result.items.map((r) => ({
        id: r.id,
        taskId: r.taskId,
        deliveryId: r.deliveryId,
        sportItemCode: r.sportItemCode,
        sportItemName: r.sportItemName,
        requirementType: r.requirementType,
        requirementValue: r.requirementValue,
        value: r.value,
        submittedAt: r.submittedAt.toISOString(),
        className: r.className,
      })),
    });
  }

  async weekDays(schoolId: string, actor: IdentityContext) {
    const student = await this.requireStudentRow(schoolId, actor);
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const { start, end } = shanghaiWeekRange(new Date());
    const weekSportDays = await this.repository.weekDays(
      school,
      student.id,
      start,
      end,
    );
    return weekSportDaysSchema.parse({ weekSportDays });
  }

  async guardianToday(
    schoolId: string,
    studentIndexId: string,
    actor: IdentityContext,
  ) {
    if (actor.identityType !== "parent") throw new ApiException(90004);
    const sid = schoolId.toLowerCase();
    const link = await this.links.findByUserAndStudent(
      actor.userId,
      studentIndexId.toLowerCase(),
    );
    if (!link || link.revokedAt) throw new ApiException(90004);
    const school = await this.tenants.forSchool(sid);
    const student = await this.repository.findStudentByIndex(
      school,
      studentIndexId.toLowerCase(),
    );
    if (!student || student.deletedAt) throw new ApiException(90004);
    const deliveries = await this.repository.deliveriesForStudent(
      school,
      student.id,
      student.classId,
    );
    const items = await Promise.all(
      deliveries.map(async (d) => {
        const submitted = await this.repository.studentCumulative(
          school,
          student.id,
          d.deliveryId,
        );
        return {
          deliveryId: d.deliveryId,
          taskId: d.taskId,
          sportItemCode: d.sportItemCode,
          sportItemName: d.sportItemName,
          requirementType: d.requirementType,
          requirementValue: d.requirementValue,
          label: d.label,
          deadline: d.deadline.toISOString(),
          className: d.className,
          submittedValue: submitted,
          completed: submitted >= d.requirementValue,
        };
      }),
    );
    const { start, end } = shanghaiWeekRange(new Date());
    const weekSportDays = await this.repository.weekDays(
      school,
      student.id,
      start,
      end,
    );
    return guardianTodaySchema.parse({
      studentIndexId: student.studentIndexId,
      studentName: student.name,
      items,
      weekSportDays,
    });
  }

  private requireTeacher(actor: IdentityContext, permission: string) {
    if (!actor.permissions.has(permission as never))
      throw new ApiException(11101);
    if (actor.identityType !== "teacher" && actor.identityType !== "school")
      throw new ApiException(90004);
  }

  private async requireStudentRow(schoolId: string, actor: IdentityContext) {
    if (actor.identityType !== "student") throw new ApiException(90004);
    if (!actor.permissions.has("school:sport-task:submit" as never))
      throw new ApiException(11101);
    const mapping = await this.logins.findByUser(actor.userId);
    if (!mapping) throw new ApiException(90004);
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const student = await this.repository.findStudentByIndex(
      school,
      mapping.studentIndexId,
    );
    if (!student || student.deletedAt || student.status !== "studying")
      throw new ApiException(90004);
    return student;
  }

  private audit(
    tx: Parameters<Parameters<typeof this.repository.transactionFor>[1]>[0],
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    input: Parameters<typeof this.repository.audit>[1],
  ) {
    if (school.datasourceKey === "default")
      return this.repository.audit(tx as never, input);
    return this.repository.auditRemote(tx as never, input);
  }
}

export { BUSINESS_ERRORS };
