import { Inject, Injectable } from "@nestjs/common";
import type { ScoreRecord } from "@smart-sport/contracts";
import { and, count, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";

export type ScoreStandardRow = {
  id: string;
  sportItemCode: string;
  gender: 0 | 1 | 2;
  stageLabel: string;
  segments: Array<{
    minRaw: number | null;
    maxRaw: number | null;
    score: number;
  }>;
  version: number;
};

@Injectable()
export class ScoresRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  /** 本校启用的运动项目字典（与运动任务同一数据源）。 */
  async enabledSportItems() {
    const rows = await this.sources.get().db.execute(sql`
        SELECT value, label FROM public.dict_items
        WHERE type_code = 'sport_item' AND enabled = true AND deleted_at IS NULL
        ORDER BY sort ASC, value ASC`);
    const list =
      (rows as unknown as { rows?: Array<{ value: string; label: string }> })
        .rows ?? (rows as unknown as Array<{ value: string; label: string }>);
    return list.map((r) => ({
      code: r.value,
      name: r.label,
      unit: r.value === "running" || r.value === "free" ? "秒" : "次",
    }));
  }

  async sportItemNames(codes: readonly string[]) {
    const unique = [...new Set(codes)].filter(Boolean);
    if (!unique.length) return new Map<string, string>();
    const rows = await this.sources.get().db.execute(sql`
        SELECT value, label FROM public.dict_items
        WHERE type_code = 'sport_item' AND value IN (${sql.join(
          unique.map((code) => sql`${code}`),
          sql`, `,
        )}) AND deleted_at IS NULL`);
    const list =
      (rows as unknown as { rows?: Array<{ value: string; label: string }> })
        .rows ?? (rows as unknown as Array<{ value: string; label: string }>);
    return new Map(list.map((r) => [r.value, r.label]));
  }

  async enabledItems(school: SchoolDatabase) {
    const rows = await school.db
      .select()
      .from(school.t.scoreItems)
      .where(
        and(
          eq(school.t.scoreItems.enabled, true),
          isNull(school.t.scoreItems.deletedAt),
        ),
      )
      .orderBy(school.t.scoreItems.sort, school.t.scoreItems.sportItemCode);
    return rows;
  }

  async findStandard(
    school: SchoolDatabase,
    sportItemCode: string,
    gender: 0 | 1 | 2,
    stageLabel?: string,
  ) {
    const rows = await school.db
      .select()
      .from(school.t.scoreStandards)
      .where(
        and(
          eq(school.t.scoreStandards.sportItemCode, sportItemCode),
          eq(school.t.scoreStandards.gender, gender),
          isNull(school.t.scoreStandards.deletedAt),
          stageLabel
            ? eq(school.t.scoreStandards.stageLabel, stageLabel)
            : undefined,
        ),
      )
      .limit(1);
    return (rows[0] ?? null) as unknown as ScoreStandardRow | null;
  }

  async listStandards(school: SchoolDatabase) {
    const rows = await school.db
      .select()
      .from(school.t.scoreStandards)
      .where(isNull(school.t.scoreStandards.deletedAt))
      .orderBy(
        school.t.scoreStandards.sportItemCode,
        school.t.scoreStandards.gender,
        school.t.scoreStandards.stageLabel,
      );
    return rows as unknown as ScoreStandardRow[];
  }

  async lockStandard(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
  ) {
    const rows = await tx
      .select()
      .from(school.t.scoreStandards)
      .where(
        and(
          eq(school.t.scoreStandards.id, id),
          isNull(school.t.scoreStandards.deletedAt),
        ),
      )
      .for("update");
    return (rows[0] ?? null) as unknown as ScoreStandardRow | null;
  }

  async insertStandard(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    values: typeof school.t.scoreStandards.$inferInsert,
  ) {
    return (
      await tx.insert(school.t.scoreStandards).values(values).returning()
    )[0];
  }

  async updateStandard(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    userId: string,
    patch: Partial<{
      sportItemCode: string;
      gender: 0 | 1 | 2;
      stageLabel: string;
      segments: ScoreStandardRow["segments"];
    }>,
  ) {
    const rows = await tx
      .update(school.t.scoreStandards)
      .set({
        ...patch,
        version: sql`${school.t.scoreStandards.version} + 1`,
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(school.t.scoreStandards.id, id),
          eq(school.t.scoreStandards.version, version),
          isNull(school.t.scoreStandards.deletedAt),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async findStudent(school: SchoolDatabase, studentId: string) {
    const rows = await school.db
      .select({
        id: school.t.students.id,
        studentNo: school.t.students.studentNo,
        name: school.t.students.name,
        gender: school.t.students.gender,
        classId: school.t.students.classId,
        status: school.t.students.status,
        studentIndexId: school.t.students.studentIndexId,
        deletedAt: school.t.students.deletedAt,
      })
      .from(school.t.students)
      .where(
        and(
          eq(school.t.students.id, studentId),
          isNull(school.t.students.deletedAt),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  /** 导入按学号定位学生：只输出学号与姓名核对所需字段，不带敏感信息。 */
  async findStudentByNo(school: SchoolDatabase, studentNo: string) {
    const rows = await school.db
      .select({
        id: school.t.students.id,
        studentNo: school.t.students.studentNo,
        name: school.t.students.name,
        status: school.t.students.status,
        deletedAt: school.t.students.deletedAt,
      })
      .from(school.t.students)
      .where(
        and(
          eq(school.t.students.studentNo, studentNo),
          isNull(school.t.students.deletedAt),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async findStudentByIndex(school: SchoolDatabase, studentIndexId: string) {
    const rows = await school.db
      .select({
        id: school.t.students.id,
        studentNo: school.t.students.studentNo,
        name: school.t.students.name,
        gender: school.t.students.gender,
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

  async teachingStudentIds(school: SchoolDatabase, classIds: string[]) {
    if (!classIds.length) return new Set<string>();
    const { db, t } = school;
    const adminRows = await db
      .select({ id: t.students.id })
      .from(t.students)
      .where(
        and(
          inArray(t.students.classId, classIds),
          isNull(t.students.deletedAt),
          eq(t.students.status, "studying"),
        ),
      );
    const teachingRows = await db
      .select({ studentId: t.teachingClassStudents.studentId })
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
          inArray(t.teachingClassStudents.teachingClassId, classIds),
          isNull(t.teachingClassStudents.deletedAt),
        ),
      );
    return new Set<string>([
      ...adminRows.map((r) => r.id),
      ...teachingRows.map((r) => r.studentId),
    ]);
  }

  /** 学生所属班级（含教学班选修）：返回全部班级键，供归属校验。 */
  async studentClassKeys(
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
    return new Set<string>([
      `admin:${classId.toLowerCase()}`,
      ...teachingRows.map((r) => `teaching:${r.teachingClassId.toLowerCase()}`),
    ]);
  }

  async findRecordByStudentItemYear(
    school: SchoolDatabase,
    studentId: string,
    academicYearId: string,
    sportItemCode: string,
  ) {
    const rows = await school.db
      .select()
      .from(school.t.scoreRecords)
      .where(
        and(
          eq(school.t.scoreRecords.studentId, studentId),
          eq(school.t.scoreRecords.academicYearId, academicYearId),
          eq(school.t.scoreRecords.sportItemCode, sportItemCode),
          isNull(school.t.scoreRecords.deletedAt),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async lockRecord(tx: SchoolTransaction, school: SchoolDatabase, id: string) {
    const rows = await tx
      .select()
      .from(school.t.scoreRecords)
      .where(
        and(
          eq(school.t.scoreRecords.id, id),
          isNull(school.t.scoreRecords.deletedAt),
        ),
      )
      .for("update");
    return rows[0] ?? null;
  }

  async insertRecord(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    values: typeof school.t.scoreRecords.$inferInsert,
  ) {
    return (
      await tx.insert(school.t.scoreRecords).values(values).returning()
    )[0];
  }

  async updateRecord(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    userId: string,
    patch: Partial<{
      rawValue: number;
      score: number | null;
      level: ScoreRecord["level"];
      published: boolean;
    }>,
  ) {
    const rows = await tx
      .update(school.t.scoreRecords)
      .set({
        ...patch,
        version: sql`${school.t.scoreRecords.version} + 1`,
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(school.t.scoreRecords.id, id),
          eq(school.t.scoreRecords.version, version),
          isNull(school.t.scoreRecords.deletedAt),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async listRecords(
    school: SchoolDatabase,
    query: {
      page: number;
      pageSize: number;
      keyword?: string;
      academicYearId: string;
      semesterId?: string;
      sportItemCode?: string;
      published?: boolean;
      studentIds?: readonly string[];
    },
  ) {
    const { db, t } = school;
    if (query.studentIds && query.studentIds.length === 0)
      return { total: 0, rows: [] };
    const filter = and(
      eq(t.scoreRecords.academicYearId, query.academicYearId),
      isNull(t.scoreRecords.deletedAt),
      query.semesterId
        ? eq(t.scoreRecords.semesterId, query.semesterId)
        : undefined,
      query.sportItemCode
        ? eq(t.scoreRecords.sportItemCode, query.sportItemCode)
        : undefined,
      query.published !== undefined
        ? eq(t.scoreRecords.published, query.published)
        : undefined,
      query.studentIds
        ? inArray(t.scoreRecords.studentId, [...query.studentIds])
        : undefined,
      query.keyword ? ilike(t.students.name, `%${query.keyword}%`) : undefined,
    );
    const total =
      (
        await db
          .select({ value: count() })
          .from(t.scoreRecords)
          .innerJoin(t.students, eq(t.students.id, t.scoreRecords.studentId))
          .where(filter)
      )[0]?.value ?? 0;
    const rows = await db
      .select({
        id: t.scoreRecords.id,
        studentId: t.scoreRecords.studentId,
        academicYearId: t.scoreRecords.academicYearId,
        semesterId: t.scoreRecords.semesterId,
        sportItemCode: t.scoreRecords.sportItemCode,
        rawValue: t.scoreRecords.rawValue,
        unit: t.scoreRecords.unit,
        score: t.scoreRecords.score,
        level: t.scoreRecords.level,
        published: t.scoreRecords.published,
        recorderIdentityId: t.scoreRecords.recorderIdentityId,
        recorderName: t.scoreRecords.recorderName,
        createdAt: t.scoreRecords.createdAt,
        version: t.scoreRecords.version,
        studentNo: t.students.studentNo,
        studentName: t.students.name,
        classId: t.students.classId,
      })
      .from(t.scoreRecords)
      .innerJoin(t.students, eq(t.students.id, t.scoreRecords.studentId))
      .where(filter)
      .orderBy(desc(t.scoreRecords.createdAt), desc(t.scoreRecords.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { total: Number(total), rows };
  }

  async publishedForStudent(
    school: SchoolDatabase,
    studentId: string,
    academicYearId: string,
  ) {
    const { db, t } = school;
    const rows = await db
      .select()
      .from(t.scoreRecords)
      .where(
        and(
          eq(t.scoreRecords.studentId, studentId),
          eq(t.scoreRecords.academicYearId, academicYearId),
          eq(t.scoreRecords.published, true),
          isNull(t.scoreRecords.deletedAt),
        ),
      )
      .orderBy(t.scoreRecords.sportItemCode);
    return rows;
  }

  async classNameFor(school: SchoolDatabase, classId: string) {
    const { db, t } = school;
    const admin = await db
      .select({
        id: t.classes.id,
        name: t.classes.name,
        stage: t.classes.stage,
        entryYear: t.classes.entryYear,
        classNo: t.classes.classNo,
      })
      .from(t.classes)
      .where(and(eq(t.classes.id, classId), isNull(t.classes.deletedAt)))
      .limit(1);
    if (admin[0])
      return (
        admin[0].name ??
        `${admin[0].stage}年级${admin[0].entryYear}级 ${admin[0].classNo}班`
      );
    const teaching = await db
      .select({ id: t.teachingClasses.id, name: t.teachingClasses.name })
      .from(t.teachingClasses)
      .where(
        and(
          eq(t.teachingClasses.id, classId),
          isNull(t.teachingClasses.deletedAt),
        ),
      )
      .limit(1);
    return teaching[0]?.name ?? classId;
  }
}
