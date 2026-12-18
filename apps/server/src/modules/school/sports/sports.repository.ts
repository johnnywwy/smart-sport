import { Inject, Injectable } from "@nestjs/common";
import { schoolStageYearsSchema } from "@smart-sport/contracts";
import {
  calculateGrade,
  type SchoolStage,
  shanghaiDate,
} from "@smart-sport/domain";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";
import { academicYears } from "../../../schema/academic.js";
import { dictItems, schoolProfiles } from "../../../schema/public.js";

export type SportDeliveryWithTask = {
  deliveryId: string;
  taskId: string;
  classKind: "admin" | "teaching";
  classId: string;
  className: string;
  expectedCount: number;
  academicYearId: string;
  semesterId: string;
  sportItemCode: string;
  sportItemName: string;
  requirementType: "count" | "duration";
  requirementValue: number;
  label: string | null;
  deadline: Date;
  status: "active" | "closed";
  createdByIdentityId: string;
  creatorName: string | null;
};

@Injectable()
export class SportsRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  /** 本校启用的运动项目字典（sport_item 类型）；不存在时调用方报错。 */
  async enabledSportItem(schoolId: string, code: string) {
    void schoolId;
    const rows = await this.sources
      .get()
      .db.select({ value: dictItems.value, label: dictItems.label })
      .from(dictItems)
      .where(
        and(
          eq(dictItems.typeCode, "sport_item"),
          eq(dictItems.value, code),
          eq(dictItems.enabled, true),
          isNull(dictItems.deletedAt),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async allSportItems() {
    const list = await this.sources
      .get()
      .db.select({ value: dictItems.value, label: dictItems.label })
      .from(dictItems)
      .where(
        and(
          eq(dictItems.typeCode, "sport_item"),
          eq(dictItems.enabled, true),
          isNull(dictItems.deletedAt),
        ),
      )
      .orderBy(asc(dictItems.sort), asc(dictItems.value));
    return list.map((r) => ({
      code: r.value,
      name: r.label,
      unit: r.value === "running" || r.value === "free" ? "秒" : "次",
    }));
  }

  /** 项目编码到显示名称的映射；名称来自全局字典，任务表本身只存编码。 */
  async sportItemNames(codes: readonly string[]) {
    const unique = [...new Set(codes)].filter(Boolean);
    if (!unique.length) return new Map<string, string>();
    const list = await this.sources
      .get()
      .db.select({ value: dictItems.value, label: dictItems.label })
      .from(dictItems)
      .where(
        and(
          eq(dictItems.typeCode, "sport_item"),
          inArray(dictItems.value, unique),
          isNull(dictItems.deletedAt),
        ),
      );
    return new Map(list.map((r) => [r.value, r.label]));
  }

  /** 教师本人任教班级（按任课关系实时查，不用数据范围代替任教关系）。 */
  async teachingClasses(
    school: SchoolDatabase,
    identityId: string,
    userId: string,
    academicYearId: string,
    semesterId: string,
  ) {
    const { db, t } = school;
    const rows = await db
      .select({
        kind: t.teacherAssignments.classKind,
        classId: t.teacherAssignments.classId,
      })
      .from(t.teacherAssignments)
      .innerJoin(
        t.teacherProfiles,
        eq(t.teacherProfiles.id, t.teacherAssignments.teacherProfileId),
      )
      .where(
        and(
          eq(t.teacherProfiles.identityId, identityId),
          eq(t.teacherProfiles.userId, userId),
          isNull(t.teacherProfiles.deletedAt),
          isNull(t.teacherAssignments.deletedAt),
          eq(t.teacherAssignments.academicYearId, academicYearId),
          or(
            and(
              eq(t.teacherAssignments.classKind, "admin"),
              isNull(t.teacherAssignments.semesterId),
            ),
            and(
              eq(t.teacherAssignments.classKind, "teaching"),
              eq(t.teacherAssignments.semesterId, semesterId),
            ),
          ),
        ),
      );
    const adminIds = [
      ...new Set(rows.filter((r) => r.kind === "admin").map((r) => r.classId)),
    ];
    const teachingIds = [
      ...new Set(
        rows.filter((r) => r.kind === "teaching").map((r) => r.classId),
      ),
    ];
    const [adminRows, teachingRows] = await Promise.all([
      adminIds.length
        ? db
            .select({
              id: t.classes.id,
              name: t.classes.name,
              stage: t.classes.stage,
              entryYear: t.classes.entryYear,
              classNo: t.classes.classNo,
            })
            .from(t.classes)
            .where(
              and(inArray(t.classes.id, adminIds), isNull(t.classes.deletedAt)),
            )
        : Promise.resolve([]),
      teachingIds.length
        ? db
            .select({ id: t.teachingClasses.id, name: t.teachingClasses.name })
            .from(t.teachingClasses)
            .where(
              and(
                inArray(t.teachingClasses.id, teachingIds),
                eq(t.teachingClasses.academicYearId, academicYearId),
                eq(t.teachingClasses.semesterId, semesterId),
                isNull(t.teachingClasses.deletedAt),
              ),
            )
        : Promise.resolve([]),
    ]);
    const adminById = new Map(adminRows.map((r) => [r.id, r]));
    const teachingById = new Map(teachingRows.map((r) => [r.id, r]));
    const [studentsByClass, gradeFormatter] = await Promise.all([
      this.studentCounts(school, adminIds, teachingIds),
      this.adminClassFormatter(school.schoolId, academicYearId),
    ]);
    return [
      ...adminIds.flatMap((id) => {
        const row = adminById.get(id);
        if (!row) return [];
        return [
          {
            classKind: "admin" as const,
            classId: id,
            className: gradeFormatter(row),
            studentCount: studentsByClass.get(`admin:${id}`) ?? 0,
          },
        ];
      }),
      ...teachingIds
        .filter((id) => teachingById.has(id))
        .map((id) => ({
          classKind: "teaching" as const,
          classId: id,
          className: teachingById.get(id)?.name ?? id,
          studentCount: studentsByClass.get(`teaching:${id}`) ?? 0,
        })),
    ].sort((a, b) => a.className.localeCompare(b.className));
  }

  private async adminClassFormatter(schoolId: string, academicYearId?: string) {
    const publicDb = this.sources.get().db;
    const [profileRows, yearRows] = await Promise.all([
      publicDb
        .select({ stageYears: schoolProfiles.stageYears })
        .from(schoolProfiles)
        .where(
          and(
            eq(schoolProfiles.schoolId, schoolId),
            isNull(schoolProfiles.deletedAt),
          ),
        )
        .limit(1),
      publicDb
        .select({ startDate: academicYears.startDate })
        .from(academicYears)
        .where(
          and(
            academicYearId
              ? eq(academicYears.id, academicYearId)
              : eq(academicYears.isCurrent, true),
            isNull(academicYears.deletedAt),
          ),
        )
        .limit(1),
    ]);
    const parsedStageYears = schoolStageYearsSchema.safeParse(
      profileRows[0]?.stageYears,
    );
    const startDate = yearRows[0]?.startDate;
    const academicStartYear = startDate
      ? Number(shanghaiDate(startDate).slice(0, 4))
      : null;

    return (row: {
      name: string | null;
      stage: number;
      entryYear: number;
      classNo: number;
    }) => {
      if (row.name) return row.name;
      const years = parsedStageYears.success
        ? (parsedStageYears.data as Record<string, number | undefined>)[
            String(row.stage)
          ]
        : undefined;
      if (!years || !academicStartYear) {
        return `${row.entryYear}级(${row.classNo})班`;
      }
      return `${
        calculateGrade({
          stage: row.stage as SchoolStage,
          years,
          enrollmentYear: row.entryYear,
          academicStartYear,
        }).name
      }(${row.classNo})班`;
    };
  }

  private async studentCounts(
    school: SchoolDatabase,
    adminIds: string[],
    teachingIds: string[],
  ) {
    const { db, t } = school;
    const map = new Map<string, number>();
    if (adminIds.length) {
      const rows = await db
        .select({ classId: t.students.classId, value: count() })
        .from(t.students)
        .where(
          and(
            inArray(t.students.classId, adminIds),
            isNull(t.students.deletedAt),
            eq(t.students.status, "studying"),
          ),
        )
        .groupBy(t.students.classId);
      for (const r of rows) map.set(`admin:${r.classId}`, Number(r.value));
    }
    if (teachingIds.length) {
      const rows = await db
        .select({
          classId: t.teachingClassStudents.teachingClassId,
          value: count(),
        })
        .from(t.teachingClassStudents)
        .innerJoin(
          t.students,
          and(
            eq(t.students.id, t.teachingClassStudents.studentId),
            isNull(t.students.deletedAt),
            eq(t.students.status, "studying"),
          ),
        )
        .where(
          and(
            inArray(t.teachingClassStudents.teachingClassId, teachingIds),
            isNull(t.teachingClassStudents.deletedAt),
          ),
        )
        .groupBy(t.teachingClassStudents.teachingClassId);
      for (const r of rows) map.set(`teaching:${r.classId}`, Number(r.value));
    }
    return map;
  }

  async insertTask(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    values: typeof school.t.sportTasks.$inferInsert,
  ) {
    return (await tx.insert(school.t.sportTasks).values(values).returning())[0];
  }

  async insertDeliveries(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    rows: Array<typeof school.t.sportTaskDeliveries.$inferInsert>,
  ) {
    if (!rows.length) return [];
    return tx.insert(school.t.sportTaskDeliveries).values(rows).returning();
  }

  /** 锁任务行并校验归属（发布教师身份）；不存在返回 null。 */
  async lockOwnedTask(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    taskId: string,
    creatorIdentityId: string,
  ) {
    const rows = await tx
      .select()
      .from(school.t.sportTasks)
      .where(
        and(
          eq(school.t.sportTasks.id, taskId),
          eq(school.t.sportTasks.creatorIdentityId, creatorIdentityId),
          isNull(school.t.sportTasks.deletedAt),
        ),
      )
      .for("update");
    return rows[0] ?? null;
  }

  async findOwnedTask(
    school: SchoolDatabase,
    taskId: string,
    creatorIdentityId: string,
  ) {
    const rows = await school.db
      .select()
      .from(school.t.sportTasks)
      .where(
        and(
          eq(school.t.sportTasks.id, taskId),
          eq(school.t.sportTasks.creatorIdentityId, creatorIdentityId),
          isNull(school.t.sportTasks.deletedAt),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async listOwned(
    school: SchoolDatabase,
    creatorIdentityId: string,
    query: {
      page: number;
      pageSize: number;
      keyword?: string;
      status?: "active" | "closed";
      academicYearId?: string;
      semesterId?: string;
    },
  ) {
    const { db, t } = school;
    const filter = and(
      eq(t.sportTasks.creatorIdentityId, creatorIdentityId),
      isNull(t.sportTasks.deletedAt),
      query.keyword
        ? ilike(t.sportTasks.sportItemCode, `%${query.keyword}%`)
        : undefined,
      query.status ? eq(t.sportTasks.status, query.status) : undefined,
      query.academicYearId
        ? eq(t.sportTasks.academicYearId, query.academicYearId)
        : undefined,
      query.semesterId
        ? eq(t.sportTasks.semesterId, query.semesterId)
        : undefined,
    );
    const total =
      (await db.select({ value: count() }).from(t.sportTasks).where(filter))[0]
        ?.value ?? 0;
    const rows = await db
      .select()
      .from(t.sportTasks)
      .where(filter)
      .orderBy(desc(t.sportTasks.createdAt), desc(t.sportTasks.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { total: Number(total), rows };
  }

  async deliveriesFor(
    school: SchoolDatabase,
    taskIds: string[],
  ): Promise<SportDeliveryWithTask[]> {
    if (!taskIds.length) return [];
    const { db, t } = school;
    const rows = await db
      .select({
        deliveryId: t.sportTaskDeliveries.id,
        taskId: t.sportTaskDeliveries.taskId,
        classKind: t.sportTaskDeliveries.classKind,
        classId: t.sportTaskDeliveries.classId,
        expectedCount: t.sportTaskDeliveries.expectedCount,
        academicYearId: t.sportTasks.academicYearId,
        semesterId: t.sportTasks.semesterId,
        sportItemCode: t.sportTasks.sportItemCode,
        requirementType: t.sportTasks.requirementType,
        requirementValue: t.sportTasks.requirementValue,
        label: t.sportTasks.label,
        deadline: t.sportTasks.deadline,
        status: t.sportTasks.status,
        createdByIdentityId: t.sportTasks.creatorIdentityId,
        creatorName: t.sportTasks.creatorName,
      })
      .from(t.sportTaskDeliveries)
      .innerJoin(
        t.sportTasks,
        eq(t.sportTasks.id, t.sportTaskDeliveries.taskId),
      )
      .where(
        and(
          inArray(t.sportTaskDeliveries.taskId, taskIds),
          isNull(t.sportTaskDeliveries.deletedAt),
          isNull(t.sportTasks.deletedAt),
        ),
      );
    const names = await this.classNames(school, rows);
    const itemNames = await this.sportItemNames(
      rows.map((r) => r.sportItemCode),
    );
    return rows.map((r) => ({
      ...r,
      classKind: r.classKind as "admin" | "teaching",
      requirementType: r.requirementType as "count" | "duration",
      status: r.status as "active" | "closed",
      sportItemName: itemNames.get(r.sportItemCode) ?? r.sportItemCode,
      className: names.get(`${r.classKind}:${r.classId}`) ?? r.classId,
    }));
  }

  /** 下发单进度：按学生聚合累计提交，实时计算已交与完成人数。 */
  async progressByDelivery(
    school: SchoolDatabase,
    deliveryIds: string[],
    requirementValue: number,
  ) {
    if (!deliveryIds.length)
      return new Map<
        string,
        { submittedCount: number; completedCount: number }
      >();
    const rows = await school.db
      .select({
        deliveryId: school.t.sportSubmissions.deliveryId,
        studentId: school.t.sportSubmissions.studentId,
        total: sql<number>`coalesce(sum(${school.t.sportSubmissions.value}),0)`,
      })
      .from(school.t.sportSubmissions)
      .where(
        and(
          inArray(school.t.sportSubmissions.deliveryId, deliveryIds),
          isNull(school.t.sportSubmissions.deletedAt),
        ),
      )
      .groupBy(
        school.t.sportSubmissions.deliveryId,
        school.t.sportSubmissions.studentId,
      );
    const map = new Map<
      string,
      { submittedCount: number; completedCount: number }
    >();
    for (const row of rows) {
      const cur = map.get(row.deliveryId) ?? {
        submittedCount: 0,
        completedCount: 0,
      };
      cur.submittedCount += 1;
      if (Number(row.total) >= requirementValue) cur.completedCount += 1;
      map.set(row.deliveryId, cur);
    }
    return map;
  }

  async classNames(
    school: SchoolDatabase,
    rows: Array<{ classKind: string; classId: string }>,
  ) {
    const { db, t } = school;
    const adminIds = [
      ...new Set(
        rows.filter((r) => r.classKind === "admin").map((r) => r.classId),
      ),
    ];
    const teachingIds = [
      ...new Set(
        rows.filter((r) => r.classKind === "teaching").map((r) => r.classId),
      ),
    ];
    const map = new Map<string, string>();
    if (adminIds.length) {
      const [adminRows, gradeFormatter] = await Promise.all([
        db
          .select({
            id: t.classes.id,
            name: t.classes.name,
            stage: t.classes.stage,
            entryYear: t.classes.entryYear,
            classNo: t.classes.classNo,
          })
          .from(t.classes)
          .where(
            and(inArray(t.classes.id, adminIds), isNull(t.classes.deletedAt)),
          ),
        this.adminClassFormatter(school.schoolId),
      ]);
      for (const r of adminRows) map.set(`admin:${r.id}`, gradeFormatter(r));
    }
    if (teachingIds.length) {
      const teachingRows = await db
        .select({ id: t.teachingClasses.id, name: t.teachingClasses.name })
        .from(t.teachingClasses)
        .where(
          and(
            inArray(t.teachingClasses.id, teachingIds),
            isNull(t.teachingClasses.deletedAt),
          ),
        );
      for (const r of teachingRows) map.set(`teaching:${r.id}`, r.name);
    }
    return map;
  }

  /** 学生本人当前班级下发单（行政班按学生 class_id；教学班按选修名单）。 */
  async deliveriesForStudent(
    school: SchoolDatabase,
    studentId: string,
    classId: string,
  ) {
    const { db, t } = school;
    const teachingRows = await db
      .select({ teachingClassId: t.teachingClassStudents.teachingClassId })
      .from(t.teachingClassStudents)
      .where(
        and(
          eq(t.teachingClassStudents.studentId, studentId),
          isNull(t.teachingClassStudents.deletedAt),
        ),
      );
    const teachingIds = teachingRows.map((r) => r.teachingClassId);
    const deliveries = await db
      .select({
        deliveryId: t.sportTaskDeliveries.id,
        taskId: t.sportTaskDeliveries.taskId,
        classKind: t.sportTaskDeliveries.classKind,
        classId: t.sportTaskDeliveries.classId,
        expectedCount: t.sportTaskDeliveries.expectedCount,
        academicYearId: t.sportTasks.academicYearId,
        semesterId: t.sportTasks.semesterId,
        sportItemCode: t.sportTasks.sportItemCode,
        requirementType: t.sportTasks.requirementType,
        requirementValue: t.sportTasks.requirementValue,
        label: t.sportTasks.label,
        deadline: t.sportTasks.deadline,
        status: t.sportTasks.status,
        createdByIdentityId: t.sportTasks.creatorIdentityId,
        creatorName: t.sportTasks.creatorName,
      })
      .from(t.sportTaskDeliveries)
      .innerJoin(
        t.sportTasks,
        eq(t.sportTasks.id, t.sportTaskDeliveries.taskId),
      )
      .where(
        and(
          isNull(t.sportTaskDeliveries.deletedAt),
          isNull(t.sportTasks.deletedAt),
          or(
            and(
              eq(t.sportTaskDeliveries.classKind, "admin"),
              eq(t.sportTaskDeliveries.classId, classId),
            ),
            teachingIds.length
              ? and(
                  eq(t.sportTaskDeliveries.classKind, "teaching"),
                  inArray(t.sportTaskDeliveries.classId, teachingIds),
                )
              : sql`false`,
          ),
        ),
      )
      .orderBy(asc(t.sportTasks.deadline));
    const names = await this.classNames(school, deliveries);
    const itemNames = await this.sportItemNames(
      deliveries.map((r) => r.sportItemCode),
    );
    return deliveries.map((r) => ({
      ...r,
      classKind: r.classKind as "admin" | "teaching",
      requirementType: r.requirementType as "count" | "duration",
      status: r.status as "active" | "closed",
      sportItemName: itemNames.get(r.sportItemCode) ?? r.sportItemCode,
      className: names.get(`${r.classKind}:${r.classId}`) ?? r.classId,
    }));
  }

  async studentCumulative(
    school: SchoolDatabase,
    studentId: string,
    deliveryId: string,
  ) {
    const rows = await school.db
      .select({
        total: sql<number>`coalesce(sum(${school.t.sportSubmissions.value}),0)`,
      })
      .from(school.t.sportSubmissions)
      .where(
        and(
          eq(school.t.sportSubmissions.studentId, studentId),
          eq(school.t.sportSubmissions.deliveryId, deliveryId),
          isNull(school.t.sportSubmissions.deletedAt),
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async findByStudentKey(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    studentId: string,
    idempotencyKey: string,
  ) {
    const rows = await tx
      .select()
      .from(school.t.sportSubmissions)
      .where(
        and(
          eq(school.t.sportSubmissions.studentId, studentId),
          eq(school.t.sportSubmissions.idempotencyKey, idempotencyKey),
          isNull(school.t.sportSubmissions.deletedAt),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async insertSubmission(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    values: typeof school.t.sportSubmissions.$inferInsert,
  ) {
    return (
      await tx.insert(school.t.sportSubmissions).values(values).returning()
    )[0];
  }

  async studentSubmissions(
    school: SchoolDatabase,
    studentId: string,
    page: number,
    pageSize: number,
  ) {
    const { db, t } = school;
    const filter = and(
      eq(t.sportSubmissions.studentId, studentId),
      isNull(t.sportSubmissions.deletedAt),
    );
    const total =
      (
        await db
          .select({ value: count() })
          .from(t.sportSubmissions)
          .where(filter)
      )[0]?.value ?? 0;
    const rows = await db
      .select({
        id: t.sportSubmissions.id,
        taskId: t.sportSubmissions.taskId,
        deliveryId: t.sportSubmissions.deliveryId,
        sportItemCode: t.sportTasks.sportItemCode,
        requirementType: t.sportTasks.requirementType,
        requirementValue: t.sportTasks.requirementValue,
        value: t.sportSubmissions.value,
        submittedAt: t.sportSubmissions.submittedAt,
        classKind: t.sportTaskDeliveries.classKind,
        classId: t.sportTaskDeliveries.classId,
      })
      .from(t.sportSubmissions)
      .innerJoin(t.sportTasks, eq(t.sportTasks.id, t.sportSubmissions.taskId))
      .innerJoin(
        t.sportTaskDeliveries,
        eq(t.sportTaskDeliveries.id, t.sportSubmissions.deliveryId),
      )
      .where(filter)
      .orderBy(
        desc(t.sportSubmissions.submittedAt),
        desc(t.sportSubmissions.id),
      )
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const names = await this.classNames(school, rows);
    const itemNames = await this.sportItemNames(
      rows.map((r) => r.sportItemCode),
    );
    return {
      total: Number(total),
      items: rows.map((r) => ({
        ...r,
        sportItemName: itemNames.get(r.sportItemCode) ?? r.sportItemCode,
        className: names.get(`${r.classKind}:${r.classId}`) ?? r.classId,
      })),
    };
  }

  async weekDays(
    school: SchoolDatabase,
    studentId: string,
    weekStart: Date,
    weekEnd: Date,
  ) {
    const rows = await school.db
      .select({ submittedAt: school.t.sportSubmissions.submittedAt })
      .from(school.t.sportSubmissions)
      .where(
        and(
          eq(school.t.sportSubmissions.studentId, studentId),
          isNull(school.t.sportSubmissions.deletedAt),
          gte(school.t.sportSubmissions.submittedAt, weekStart),
          lt(school.t.sportSubmissions.submittedAt, weekEnd),
        ),
      );
    const days = new Set(
      rows.map((r) => r.submittedAt.toISOString().slice(0, 10)),
    );
    return days.size;
  }

  /** 任务详情学生明细：下发范围内学生名单 + 本人累计。 */
  async taskStudents(
    school: SchoolDatabase,
    _taskId: string,
    deliveries: SportDeliveryWithTask[],
  ) {
    const { db, t } = school;
    const result: Array<{
      studentId: string;
      studentNo: string;
      name: string;
      deliveryId: string;
      className: string;
      submittedValue: number;
      completed: boolean;
      lastSubmittedAt: string | null;
    }> = [];
    for (const delivery of deliveries) {
      const roster =
        delivery.classKind === "admin"
          ? await db
              .select({
                id: t.students.id,
                studentNo: t.students.studentNo,
                name: t.students.name,
              })
              .from(t.students)
              .where(
                and(
                  eq(t.students.classId, delivery.classId),
                  isNull(t.students.deletedAt),
                  eq(t.students.status, "studying"),
                ),
              )
          : await db
              .select({
                id: t.students.id,
                studentNo: t.students.studentNo,
                name: t.students.name,
              })
              .from(t.teachingClassStudents)
              .innerJoin(
                t.students,
                and(
                  eq(t.students.id, t.teachingClassStudents.studentId),
                  isNull(t.students.deletedAt),
                  eq(t.students.status, "studying"),
                ),
              )
              .where(
                and(
                  eq(t.teachingClassStudents.teachingClassId, delivery.classId),
                  isNull(t.teachingClassStudents.deletedAt),
                ),
              );
      const subs = await db
        .select({
          studentId: t.sportSubmissions.studentId,
          total: sql<number>`coalesce(sum(${t.sportSubmissions.value}),0)`,
          lastSubmittedAt: sql<Date | null>`max(${t.sportSubmissions.submittedAt})`,
        })
        .from(t.sportSubmissions)
        .where(
          and(
            eq(t.sportSubmissions.deliveryId, delivery.deliveryId),
            isNull(t.sportSubmissions.deletedAt),
          ),
        )
        .groupBy(t.sportSubmissions.studentId);
      const byStudent = new Map(subs.map((r) => [r.studentId, r]));
      for (const student of roster) {
        const agg = byStudent.get(student.id);
        const submitted = Number(agg?.total ?? 0);
        result.push({
          studentId: student.id,
          studentNo: student.studentNo,
          name: student.name,
          deliveryId: delivery.deliveryId,
          className: delivery.className,
          submittedValue: submitted,
          completed: submitted >= delivery.requirementValue,
          lastSubmittedAt: agg?.lastSubmittedAt
            ? new Date(agg.lastSubmittedAt as unknown as string).toISOString()
            : null,
        });
      }
    }
    return result.sort(
      (a, b) =>
        a.className.localeCompare(b.className) ||
        a.studentNo.localeCompare(b.studentNo),
    );
  }

  async updateTask(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    actorId: string,
    changes: Partial<{
      requirementValue: number;
      label: string | null;
      deadline: Date;
      status: "active" | "closed";
    }>,
  ) {
    const tt = school.t.sportTasks;
    return (
      await tx
        .update(tt)
        .set({
          ...changes,
          version: sql`${tt.version}+1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(
          and(eq(tt.id, id), eq(tt.version, version), isNull(tt.deletedAt)),
        )
        .returning()
    )[0];
  }

  async softDeleteTask(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    actorId: string,
  ) {
    const tt = school.t.sportTasks;
    const now = new Date();
    return (
      await tx
        .update(tt)
        .set({
          deletedAt: now,
          version: sql`${tt.version}+1`,
          updatedAt: now,
          updatedBy: actorId,
        })
        .where(
          and(eq(tt.id, id), eq(tt.version, version), isNull(tt.deletedAt)),
        )
        .returning()
    )[0];
  }

  /** 事务内累计：提交后立刻回读本事务已插入行，保证幂等回放与落库口径一致。 */
  async cumulativeInTx(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    studentId: string,
    deliveryId: string,
  ) {
    const rows = await tx
      .select({
        total: sql<number>`coalesce(sum(${school.t.sportSubmissions.value}),0)`,
      })
      .from(school.t.sportSubmissions)
      .where(
        and(
          eq(school.t.sportSubmissions.studentId, studentId),
          eq(school.t.sportSubmissions.deliveryId, deliveryId),
          isNull(school.t.sportSubmissions.deletedAt),
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  /** 学生本人行（学校库学生 + 索引映射在服务层校验）。 */
  async findStudentRow(school: SchoolDatabase, studentId: string) {
    const rows = await school.db
      .select({
        id: school.t.students.id,
        studentNo: school.t.students.studentNo,
        name: school.t.students.name,
        classId: school.t.students.classId,
        status: school.t.students.status,
        studentIndexId: school.t.students.studentIndexId,
        deletedAt: school.t.students.deletedAt,
      })
      .from(school.t.students)
      .where(eq(school.t.students.id, studentId))
      .limit(1);
    return rows[0] ?? null;
  }

  async findStudentByIndex(school: SchoolDatabase, studentIndexId: string) {
    const rows = await school.db
      .select({
        id: school.t.students.id,
        studentNo: school.t.students.studentNo,
        name: school.t.students.name,
        classId: school.t.students.classId,
        status: school.t.students.status,
        studentIndexId: school.t.students.studentIndexId,
        deletedAt: school.t.students.deletedAt,
      })
      .from(school.t.students)
      .where(
        and(
          eq(school.t.students.studentIndexId, studentIndexId),
          isNull(school.t.students.deletedAt),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }
}
