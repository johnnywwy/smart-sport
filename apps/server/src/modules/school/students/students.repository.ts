import { Inject, Injectable } from "@nestjs/common";
import type { StudentListQuery } from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  ne,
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
  classScopeFilter,
  deletedStudentScopeFilter,
  type SchoolRowScope,
  studentScopeFilter,
} from "../../../infra/tenant/scope-filter.js";
import { dictItems } from "../../../schema/public.js";
import {
  type StudentIndexHistoryEntry,
  type StudentIndexStatus,
  studentIndex,
} from "../../../schema/student-index.js";

@Injectable()
export class StudentsRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  async listDocumentTypes() {
    return this.sources
      .get()
      .db.select({
        value: dictItems.value,
        label: dictItems.label,
      })
      .from(dictItems)
      .where(
        and(
          eq(dictItems.typeCode, "document_type"),
          eq(dictItems.enabled, true),
          isNull(dictItems.deletedAt),
        ),
      )
      .orderBy(asc(dictItems.sort), asc(dictItems.id));
  }

  async findIdType(tx: SchoolTransaction, value: string) {
    return (
      (
        await tx
          .select({ enabled: dictItems.enabled })
          .from(dictItems)
          .where(
            and(
              eq(dictItems.typeCode, "document_type"),
              eq(dictItems.value, value),
              isNull(dictItems.deletedAt),
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async list(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    query: StudentListQuery,
    id?: string,
    deletedAfter?: Date,
  ) {
    const { db, t } = school;
    const s = t.students;
    const kw = query.keyword
      ? `%${query.keyword.replace(/[\\%_]/g, "\\$&")}%`
      : null;
    const effectiveClassId = sql<string>`COALESCE(${t.studentEnrollments.classId}, ${s.classId})`;
    const filter = and(
      deletedAfter
        ? deletedStudentScopeFilter(school, scope, deletedAfter)
        : studentScopeFilter(school, scope),
      id ? eq(s.id, id) : undefined,
      query.status ? eq(s.status, query.status) : undefined,
      query.classId ? eq(effectiveClassId, query.classId) : undefined,
      kw ? or(ilike(s.name, kw), ilike(s.studentNo, kw)) : undefined,
      query.teachingClassId
        ? exists(
            db
              .select({ id: t.teachingClassStudents.id })
              .from(t.teachingClassStudents)
              .innerJoin(
                t.teachingClasses,
                eq(
                  t.teachingClasses.id,
                  t.teachingClassStudents.teachingClassId,
                ),
              )
              .where(
                and(
                  eq(t.teachingClassStudents.studentId, s.id),
                  eq(
                    t.teachingClassStudents.teachingClassId,
                    query.teachingClassId,
                  ),
                  eq(t.teachingClasses.academicYearId, scope.academicYearId),
                  eq(t.teachingClasses.semesterId, scope.semesterId),
                  isNull(t.teachingClassStudents.deletedAt),
                  isNull(t.teachingClasses.deletedAt),
                ),
              ),
          )
        : undefined,
    );
    const total =
      (
        await db
          .select({ value: count() })
          .from(s)
          .leftJoin(
            t.studentEnrollments,
            and(
              eq(t.studentEnrollments.studentId, s.id),
              eq(t.studentEnrollments.academicYearId, scope.academicYearId),
              isNull(t.studentEnrollments.deletedAt),
            ),
          )
          .where(filter)
      )[0]?.value ?? 0;
    const rows = await db
      .select({
        id: s.id,
        studentNo: s.studentNo,
        name: s.name,
        gender: s.gender,
        birthday: s.birthday,
        idType: s.idType,
        idCardEnc: s.idCardEnc,
        classId: effectiveClassId,
        stage: t.classes.stage,
        entryYear: t.classes.entryYear,
        classNo: t.classes.classNo,
        adminName: t.classes.name,
        status: s.status,
        version: s.version,
        deletedAt: s.deletedAt,
      })
      .from(s)
      .leftJoin(
        t.studentEnrollments,
        and(
          eq(t.studentEnrollments.studentId, s.id),
          eq(t.studentEnrollments.academicYearId, scope.academicYearId),
          isNull(t.studentEnrollments.deletedAt),
        ),
      )
      .innerJoin(t.classes, eq(t.classes.id, effectiveClassId))
      .where(filter)
      .orderBy(asc(s.studentNo), asc(s.name), asc(s.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const teaching = rows.length
      ? await db
          .select({
            studentId: t.teachingClassStudents.studentId,
            name: t.teachingClasses.name,
          })
          .from(t.teachingClassStudents)
          .innerJoin(
            t.teachingClasses,
            eq(t.teachingClasses.id, t.teachingClassStudents.teachingClassId),
          )
          .where(
            and(
              inArray(
                t.teachingClassStudents.studentId,
                rows.map((r) => r.id),
              ),
              eq(t.teachingClasses.academicYearId, scope.academicYearId),
              eq(t.teachingClasses.semesterId, scope.semesterId),
              isNull(t.teachingClassStudents.deletedAt),
              isNull(t.teachingClasses.deletedAt),
            ),
          )
          .orderBy(asc(t.teachingClasses.name), asc(t.teachingClasses.id))
      : [];
    const names = new Map<string, string[]>();
    for (const row of teaching)
      names.set(row.studentId, [...(names.get(row.studentId) ?? []), row.name]);
    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        studentNo: row.studentNo,
        name: row.name,
        gender: row.gender as 1 | 2,
        birthday: row.birthday,
        idType: row.idType,
        idCardEnc: row.idCardEnc,
        classId: row.classId,
        className: this.formatClassName(scope, row),
        status: row.status,
        version: row.version,
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
        teachingClasses: names.get(row.id) ?? [],
      })),
    };
  }

  async allowedIds(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    ids: string[],
    deletedAfter?: Date,
  ) {
    if (!ids.length) return new Set<string>();
    const rows = await school.db
      .select({ id: school.t.students.id })
      .from(school.t.students)
      .where(
        and(
          inArray(school.t.students.id, ids),
          deletedAfter
            ? deletedStudentScopeFilter(school, scope, deletedAfter)
            : studentScopeFilter(school, scope),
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
      (
        await school.db
          .select({
            id: school.t.students.id,
            idType: school.t.students.idType,
            idCardEnc: school.t.students.idCardEnc,
          })
          .from(school.t.students)
          .where(
            and(
              eq(school.t.students.id, id),
              deletedAfter
                ? deletedStudentScopeFilter(school, scope, deletedAfter)
                : studentScopeFilter(school, scope),
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async findScopedClass(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    classId: string,
  ) {
    return (
      (
        await tx
          .select({ id: school.t.classes.id })
          .from(school.t.classes)
          .where(
            and(
              eq(school.t.classes.id, classId),
              classScopeFilter(school, scope),
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async findByStudentNo(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    studentNo: string,
    excludeId?: string,
  ) {
    return (
      (
        await tx
          .select({ id: school.t.students.id })
          .from(school.t.students)
          .where(
            and(
              eq(school.t.students.studentNo, studentNo),
              isNull(school.t.students.deletedAt),
              excludeId ? ne(school.t.students.id, excludeId) : undefined,
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  /** 只读预检（独立数据源两阶段第一阶段前）：不加行锁地读索引现状。 */
  async lockIndexByHashReadOnly(idHash: string) {
    return (
      (
        await this.sources
          .get()
          .db.select()
          .from(studentIndex)
          .where(
            and(
              eq(studentIndex.idHash, idHash),
              isNull(studentIndex.deletedAt),
            ),
          )
          .orderBy(
            sql`CASE WHEN ${studentIndex.status} = 'studying' THEN 0 ELSE 1 END`,
            desc(studentIndex.updatedAt),
            desc(studentIndex.id),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async lockIndexByHash(tx: SchoolTransaction, idHash: string) {
    return (
      (
        await tx
          .select()
          .from(studentIndex)
          .where(
            and(
              eq(studentIndex.idHash, idHash),
              isNull(studentIndex.deletedAt),
            ),
          )
          .orderBy(
            sql`CASE WHEN ${studentIndex.status} = 'studying' THEN 0 ELSE 1 END`,
            desc(studentIndex.updatedAt),
            desc(studentIndex.id),
          )
          .limit(1)
          .for("update")
      )[0] ?? null
    );
  }

  async lockIndexById(tx: SchoolTransaction, id: string) {
    return (
      (
        await tx
          .select()
          .from(studentIndex)
          .where(and(eq(studentIndex.id, id), isNull(studentIndex.deletedAt)))
          .limit(1)
          .for("update")
      )[0] ?? null
    );
  }

  async insertIndex(
    tx: SchoolTransaction,
    values: typeof studentIndex.$inferInsert,
  ) {
    return (await tx.insert(studentIndex).values(values).returning())[0];
  }

  async updateIndex(
    tx: SchoolTransaction,
    id: string,
    actorId: string,
    changes: {
      idHash?: string;
      schoolId?: string;
      studentId?: string;
      status?: StudentIndexStatus;
      history?: StudentIndexHistoryEntry[];
    },
  ) {
    return (
      await tx
        .update(studentIndex)
        .set({
          ...changes,
          version: sql`${studentIndex.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(and(eq(studentIndex.id, id), isNull(studentIndex.deletedAt)))
        .returning()
    )[0];
  }

  async softDeleteIndex(
    tx: SchoolTransaction,
    id: string,
    schoolId: string,
    studentId: string,
    actorId: string,
  ) {
    await tx
      .update(studentIndex)
      .set({
        deletedAt: new Date(),
        version: sql`${studentIndex.version} + 1`,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .where(
        and(
          eq(studentIndex.id, id),
          eq(studentIndex.schoolId, schoolId),
          eq(studentIndex.studentId, studentId),
          isNull(studentIndex.deletedAt),
        ),
      );
  }

  /** 恢复学生时同步恢复查重索引；索引不处于已删状态时整体回滚。 */
  async restoreIndex(
    tx: SchoolTransaction,
    id: string,
    schoolId: string,
    studentId: string,
    actorId: string,
  ) {
    const rows = await tx
      .update(studentIndex)
      .set({
        deletedAt: null,
        version: sql`${studentIndex.version} + 1`,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .where(
        and(
          eq(studentIndex.id, id),
          eq(studentIndex.schoolId, schoolId),
          eq(studentIndex.studentId, studentId),
          sql`${studentIndex.deletedAt} IS NOT NULL`,
        ),
      )
      .returning({ id: studentIndex.id });
    return rows.length > 0;
  }

  async insertStudent(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    values: typeof school.t.students.$inferInsert,
  ) {
    return (await tx.insert(school.t.students).values(values).returning())[0];
  }

  async insertEnrollment(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    values: typeof school.t.studentEnrollments.$inferInsert,
  ) {
    return (
      await tx.insert(school.t.studentEnrollments).values(values).returning()
    )[0];
  }

  async upsertEnrollment(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    studentId: string,
    academicYearId: string,
    classId: string,
    actorId: string,
    newId: string,
  ) {
    const e = school.t.studentEnrollments;
    const updated = await tx
      .update(e)
      .set({
        classId,
        version: sql`${e.version} + 1`,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .where(
        and(
          eq(e.studentId, studentId),
          eq(e.academicYearId, academicYearId),
          isNull(e.deletedAt),
        ),
      )
      .returning({ id: e.id });
    if (updated.length === 0) {
      await tx.insert(e).values({
        id: newId,
        studentId,
        academicYearId,
        classId,
        createdBy: actorId,
        updatedBy: actorId,
      });
    }
  }

  async lockTarget(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    deletedAfter?: Date,
  ) {
    return (
      (
        await tx
          .select()
          .from(school.t.students)
          .where(
            and(
              eq(school.t.students.id, id),
              deletedAfter
                ? deletedStudentScopeFilter(school, scope, deletedAfter)
                : studentScopeFilter(school, scope),
            ),
          )
          .for("update")
      )[0] ?? null
    );
  }

  async restoreStudent(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    version: number,
    actorId: string,
    deletedAfter: Date,
  ) {
    const s = school.t.students;
    return (
      await tx
        .update(s)
        .set({
          deletedAt: null,
          version: sql`${s.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(
          and(
            eq(s.id, id),
            eq(s.version, version),
            deletedStudentScopeFilter(school, scope, deletedAfter),
          ),
        )
        .returning()
    )[0];
  }

  async updateStudent(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    actorId: string,
    changes: {
      studentNo?: string;
      name?: string;
      gender?: number;
      birthday?: Date;
      idType?: string;
      idCardEnc?: string;
      idCardHash?: string;
      classId?: string;
      status?: "studying" | "transferred_out" | "graduated" | "suspended";
    },
  ) {
    const s = school.t.students;
    return (
      (
        await tx
          .update(s)
          .set({
            ...changes,
            version: sql`${s.version} + 1`,
            updatedAt: new Date(),
            updatedBy: actorId,
          })
          .where(and(eq(s.id, id), eq(s.version, version), isNull(s.deletedAt)))
          .returning()
      )[0] ?? null
    );
  }

  async softDeleteStudent(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    actorId: string,
  ) {
    const now = new Date();
    const s = school.t.students;
    const deleted = (
      await tx
        .update(s)
        .set({
          deletedAt: now,
          version: sql`${s.version} + 1`,
          updatedAt: now,
          updatedBy: actorId,
        })
        .where(and(eq(s.id, id), eq(s.version, version), isNull(s.deletedAt)))
        .returning({ id: s.id, version: s.version })
    )[0];
    if (!deleted) return null;
    await tx
      .update(school.t.studentEnrollments)
      .set({
        deletedAt: now,
        version: sql`${school.t.studentEnrollments.version} + 1`,
        updatedAt: now,
        updatedBy: actorId,
      })
      .where(
        and(
          eq(school.t.studentEnrollments.studentId, id),
          isNull(school.t.studentEnrollments.deletedAt),
        ),
      );
    await tx
      .update(school.t.teachingClassStudents)
      .set({
        deletedAt: now,
        version: sql`${school.t.teachingClassStudents.version} + 1`,
        updatedAt: now,
        updatedBy: actorId,
      })
      .where(
        and(
          eq(school.t.teachingClassStudents.studentId, id),
          isNull(school.t.teachingClassStudents.deletedAt),
        ),
      );
    return deleted;
  }

  private formatClassName(
    scope: SchoolRowScope,
    row: {
      stage: number;
      entryYear: number;
      classNo: number;
      adminName: string | null;
    },
  ) {
    if (row.adminName) return row.adminName;
    const years = scope.stageYears[String(row.stage)];
    if (!years) return `${row.entryYear}级(${row.classNo})班`;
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
