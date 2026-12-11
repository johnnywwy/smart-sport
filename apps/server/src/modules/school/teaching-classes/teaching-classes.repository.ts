import { Inject, Injectable } from "@nestjs/common";
import type {
  TeachingClassListQuery,
  TeachingClassStudentCandidateQuery,
} from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";
import {
  deletedTeachingClassScopeFilter,
  type SchoolRowScope,
  teachingClassScopeFilter,
} from "../../../infra/tenant/scope-filter.js";

@Injectable()
export class TeachingClassesRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  async allowedIds(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    ids: string[],
    deletedAfter?: Date,
  ) {
    if (!ids.length) return new Set<string>();
    const rows = await school.db
      .select({ id: school.t.teachingClasses.id })
      .from(school.t.teachingClasses)
      .where(
        and(
          inArray(school.t.teachingClasses.id, ids),
          deletedAfter
            ? deletedTeachingClassScopeFilter(school, scope, deletedAfter)
            : teachingClassScopeFilter(school, scope),
        ),
      );
    return new Set(rows.map((row) => row.id));
  }

  async findScoped(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    deletedAfter?: Date,
  ) {
    return (
      await school.db
        .select({ id: school.t.teachingClasses.id })
        .from(school.t.teachingClasses)
        .where(
          and(
            eq(school.t.teachingClasses.id, id),
            deletedAfter
              ? deletedTeachingClassScopeFilter(school, scope, deletedAfter)
              : teachingClassScopeFilter(school, scope),
          ),
        )
    )[0];
  }

  async list(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    query: TeachingClassListQuery,
    id?: string,
    deletedAfter?: Date,
  ) {
    const { db, t } = school;
    const tc = t.teachingClasses;
    const filter = and(
      deletedAfter
        ? deletedTeachingClassScopeFilter(school, scope, deletedAfter)
        : teachingClassScopeFilter(school, scope),
      id ? eq(tc.id, id) : undefined,
      query.status !== undefined ? eq(tc.status, query.status) : undefined,
      query.keyword
        ? ilike(tc.name, `%${query.keyword.replace(/[\\%_]/g, "\\$&")}%`)
        : undefined,
    );
    const total =
      (await db.select({ value: count() }).from(tc).where(filter))[0]?.value ??
      0;
    const rows = await db
      .select({
        id: tc.id,
        academicYearId: tc.academicYearId,
        semesterId: tc.semesterId,
        name: tc.name,
        sportItemCode: tc.sportItemCode,
        status: tc.status,
        version: tc.version,
        deletedAt: tc.deletedAt,
      })
      .from(tc)
      .where(filter)
      .orderBy(asc(tc.name), asc(tc.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const ids = rows.map((row) => row.id);
    const studentCounts = new Map<string, number>();
    const teacherMap = new Map<string, Array<{ id: string; name: string }>>();
    if (ids.length && !deletedAfter) {
      const countRows = await db
        .select({
          teachingClassId: t.teachingClassStudents.teachingClassId,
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
            isNull(t.teachingClassStudents.deletedAt),
            inArray(t.teachingClassStudents.teachingClassId, ids),
          ),
        )
        .groupBy(t.teachingClassStudents.teachingClassId);
      for (const row of countRows)
        studentCounts.set(row.teachingClassId, row.value);

      const teacherRows = await db
        .select({
          teachingClassId: t.teacherAssignments.classId,
          id: t.teacherProfiles.id,
          name: t.teacherProfiles.name,
        })
        .from(t.teacherAssignments)
        .innerJoin(
          t.teacherProfiles,
          and(
            eq(t.teacherProfiles.id, t.teacherAssignments.teacherProfileId),
            isNull(t.teacherProfiles.deletedAt),
          ),
        )
        .where(
          and(
            isNull(t.teacherAssignments.deletedAt),
            eq(t.teacherAssignments.classKind, "teaching"),
            eq(t.teacherAssignments.academicYearId, scope.academicYearId),
            eq(t.teacherAssignments.semesterId, scope.semesterId),
            inArray(t.teacherAssignments.classId, ids),
          ),
        )
        .orderBy(asc(t.teacherProfiles.name), asc(t.teacherProfiles.id));
      for (const row of teacherRows) {
        const list = teacherMap.get(row.teachingClassId) ?? [];
        if (!list.some((item) => item.id === row.id))
          list.push({ id: row.id, name: row.name });
        teacherMap.set(row.teachingClassId, list);
      }
    }

    return {
      total,
      items: rows.map((row) => ({
        ...row,
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
        studentCount: studentCounts.get(row.id) ?? 0,
        teachers: teacherMap.get(row.id) ?? [],
      })),
    };
  }

  async students(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    teachingClassId: string,
  ) {
    const { db, t } = school;
    const rows = await db
      .select({
        id: t.students.id,
        studentNo: t.students.studentNo,
        name: t.students.name,
        gender: t.students.gender,
        stage: t.classes.stage,
        entryYear: t.classes.entryYear,
        classNo: t.classes.classNo,
        adminName: t.classes.name,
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
      .leftJoin(
        t.studentEnrollments,
        and(
          eq(t.studentEnrollments.studentId, t.students.id),
          eq(t.studentEnrollments.academicYearId, scope.academicYearId),
          isNull(t.studentEnrollments.deletedAt),
        ),
      )
      .leftJoin(
        t.classes,
        and(
          eq(t.classes.id, t.studentEnrollments.classId),
          isNull(t.classes.deletedAt),
        ),
      )
      .where(
        and(
          isNull(t.teachingClassStudents.deletedAt),
          eq(t.teachingClassStudents.teachingClassId, teachingClassId),
        ),
      )
      .orderBy(asc(t.students.studentNo), asc(t.students.id));
    return rows.map((row) => ({
      id: row.id,
      studentNo: row.studentNo,
      name: row.name,
      gender: row.gender as 1 | 2,
      className: this.formatClassName(scope, row),
    }));
  }

  async studentCandidates(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    query: TeachingClassStudentCandidateQuery,
  ) {
    const { db, t } = school;
    const kw = query.keyword
      ? `%${query.keyword.replace(/[\\%_]/g, "\\$&")}%`
      : null;
    const filter = and(
      isNull(t.students.deletedAt),
      eq(t.students.status, "studying"),
      kw
        ? or(ilike(t.students.name, kw), ilike(t.students.studentNo, kw))
        : undefined,
    );
    const total =
      (await db.select({ value: count() }).from(t.students).where(filter))[0]
        ?.value ?? 0;
    const rows = await db
      .select({
        id: t.students.id,
        studentNo: t.students.studentNo,
        name: t.students.name,
        gender: t.students.gender,
        stage: t.classes.stage,
        entryYear: t.classes.entryYear,
        classNo: t.classes.classNo,
        adminName: t.classes.name,
      })
      .from(t.students)
      .leftJoin(
        t.studentEnrollments,
        and(
          eq(t.studentEnrollments.studentId, t.students.id),
          eq(t.studentEnrollments.academicYearId, scope.academicYearId),
          isNull(t.studentEnrollments.deletedAt),
        ),
      )
      .leftJoin(
        t.classes,
        and(
          eq(t.classes.id, t.studentEnrollments.classId),
          isNull(t.classes.deletedAt),
        ),
      )
      .where(filter)
      .orderBy(asc(t.students.studentNo), asc(t.students.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        studentNo: row.studentNo,
        name: row.name,
        gender: row.gender as 1 | 2,
        className: this.formatClassName(scope, row),
      })),
    };
  }

  async insert(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    values: typeof school.t.teachingClasses.$inferInsert,
  ) {
    return (
      await tx.insert(school.t.teachingClasses).values(values).returning()
    )[0];
  }

  async lockTarget(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    deletedAfter?: Date,
  ) {
    return (
      await tx
        .select()
        .from(school.t.teachingClasses)
        .where(
          and(
            eq(school.t.teachingClasses.id, id),
            deletedAfter
              ? deletedTeachingClassScopeFilter(school, scope, deletedAfter)
              : teachingClassScopeFilter(school, scope),
          ),
        )
        .for("update")
    )[0];
  }

  async restore(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    version: number,
    actorId: string,
    deletedAfter: Date,
  ) {
    const tc = school.t.teachingClasses;
    const now = new Date();
    return (
      await tx
        .update(tc)
        .set({
          deletedAt: null,
          version: sql`${tc.version}+1`,
          updatedAt: now,
          updatedBy: actorId,
        })
        .where(
          and(
            eq(tc.id, id),
            eq(tc.version, version),
            deletedTeachingClassScopeFilter(school, scope, deletedAfter),
          ),
        )
        .returning()
    )[0];
  }

  async update(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    actorId: string,
    changes: { name?: string; sportItemCode?: string | null; status?: number },
  ) {
    const tc = school.t.teachingClasses;
    return (
      await tx
        .update(tc)
        .set({
          ...changes,
          version: sql`${tc.version}+1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(
          and(eq(tc.id, id), eq(tc.version, version), isNull(tc.deletedAt)),
        )
        .returning()
    )[0];
  }

  async activeStudentCount(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
  ) {
    const t = school.t;
    return (
      (
        await tx
          .select({ value: count() })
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
              eq(t.teachingClassStudents.teachingClassId, id),
              isNull(t.teachingClassStudents.deletedAt),
            ),
          )
      )[0]?.value ?? 0
    );
  }

  async softDelete(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    actorId: string,
  ) {
    const tc = school.t.teachingClasses;
    const now = new Date();
    return (
      await tx
        .update(tc)
        .set({
          deletedAt: now,
          version: sql`${tc.version}+1`,
          updatedAt: now,
          updatedBy: actorId,
        })
        .where(
          and(eq(tc.id, id), eq(tc.version, version), isNull(tc.deletedAt)),
        )
        .returning()
    )[0];
  }

  async studyingStudentIds(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    studentIds: string[],
  ) {
    if (!studentIds.length) return new Set<string>();
    const rows = await tx
      .select({ id: school.t.students.id })
      .from(school.t.students)
      .where(
        and(
          inArray(school.t.students.id, studentIds),
          isNull(school.t.students.deletedAt),
          eq(school.t.students.status, "studying"),
        ),
      );
    return new Set(rows.map((row) => row.id));
  }

  async activeRoster(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    teachingClassId: string,
  ) {
    const tcs = school.t.teachingClassStudents;
    return tx
      .select({ id: tcs.id, studentId: tcs.studentId })
      .from(tcs)
      .where(
        and(eq(tcs.teachingClassId, teachingClassId), isNull(tcs.deletedAt)),
      )
      .for("update");
  }

  async removeStudents(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    ids: string[],
    actorId: string,
  ) {
    if (!ids.length) return;
    const tcs = school.t.teachingClassStudents;
    const now = new Date();
    await tx
      .update(tcs)
      .set({
        deletedAt: now,
        version: sql`${tcs.version}+1`,
        updatedAt: now,
        updatedBy: actorId,
      })
      .where(and(inArray(tcs.id, ids), isNull(tcs.deletedAt)));
  }

  async addStudents(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    rows: Array<typeof school.t.teachingClassStudents.$inferInsert>,
  ) {
    if (!rows.length) return;
    await tx.insert(school.t.teachingClassStudents).values(rows);
  }

  private formatClassName(
    scope: SchoolRowScope,
    row: {
      stage: number | null;
      entryYear: number | null;
      classNo: number | null;
      adminName: string | null;
    },
  ) {
    if (row.adminName) return row.adminName;
    if (!row.stage || !row.entryYear || !row.classNo) return null;
    const years = scope.stageYears[String(row.stage)];
    if (!years) return null;
    return `${
      calculateGrade({
        stage: row.stage as SchoolStage,
        years,
        enrollmentYear: row.entryYear,
        academicStartYear: scope.academicStartYear,
      }).name
    }(${row.classNo})班`;
  }
}
