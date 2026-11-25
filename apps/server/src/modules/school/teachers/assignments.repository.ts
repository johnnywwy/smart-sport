import { Inject, Injectable } from "@nestjs/common";
import { shanghaiDate } from "@smart-sport/domain";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";
import {
  classScopeFilter,
  type SchoolRowScope,
  teachingClassScopeFilter,
} from "../../../infra/tenant/scope-filter.js";
import { assignmentScopeFilter } from "../../../infra/tenant/teacher-scope-filter.js";
import { academicYears } from "../../../schema/academic.js";

@Injectable()
export class AssignmentsRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  async findActiveTeacher(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    teacherId: string,
  ) {
    return (
      await tx
        .select({
          id: school.t.teacherProfiles.id,
          name: school.t.teacherProfiles.name,
        })
        .from(school.t.teacherProfiles)
        .where(
          and(
            eq(school.t.teacherProfiles.id, teacherId),
            isNull(school.t.teacherProfiles.deletedAt),
          ),
        )
        .for("update")
    )[0];
  }

  async scopedAdminClasses(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    ids: string[],
  ) {
    if (!ids.length)
      return new Map<
        string,
        { id: string; stage: number; entryYear: number }
      >();
    const rows = await tx
      .select({
        id: school.t.classes.id,
        stage: school.t.classes.stage,
        entryYear: school.t.classes.entryYear,
      })
      .from(school.t.classes)
      .where(
        and(inArray(school.t.classes.id, ids), classScopeFilter(school, scope)),
      );
    return new Map(rows.map((row) => [row.id, row]));
  }

  async scopedTeachingClasses(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    ids: string[],
  ) {
    if (!ids.length) return new Set<string>();
    const rows = await tx
      .select({ id: school.t.teachingClasses.id })
      .from(school.t.teachingClasses)
      .where(
        and(
          inArray(school.t.teachingClasses.id, ids),
          eq(school.t.teachingClasses.academicYearId, scope.academicYearId),
          eq(school.t.teachingClasses.semesterId, scope.semesterId),
          teachingClassScopeFilter(school, scope),
        ),
      );
    return new Set(rows.map((row) => row.id));
  }

  async scopedTeacherAssignments(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    teacherId: string,
  ) {
    const a = school.t.teacherAssignments;
    return tx
      .select()
      .from(a)
      .where(
        and(
          eq(a.teacherProfileId, teacherId),
          assignmentScopeFilter(school, scope),
        ),
      )
      .for("update");
  }

  async clearOtherHeads(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    academicYearId: string,
    adminClassIds: string[],
    teacherId: string,
    actorId: string,
  ) {
    if (!adminClassIds.length) return;
    const a = school.t.teacherAssignments;
    await tx
      .update(a)
      .set({
        isHead: false,
        version: sql`${a.version}+1`,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .where(
        and(
          isNull(a.deletedAt),
          eq(a.academicYearId, academicYearId),
          eq(a.classKind, "admin"),
          inArray(a.classId, adminClassIds),
          ne(a.teacherProfileId, teacherId),
          eq(a.isHead, true),
        ),
      );
  }

  async updateAssignmentHead(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    isHead: boolean,
    actorId: string,
  ) {
    const a = school.t.teacherAssignments;
    await tx
      .update(a)
      .set({
        isHead,
        version: sql`${a.version}+1`,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .where(and(eq(a.id, id), isNull(a.deletedAt)));
  }

  async softDeleteAssignments(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    ids: string[],
    actorId: string,
  ) {
    if (!ids.length) return;
    const a = school.t.teacherAssignments;
    const now = new Date();
    await tx
      .update(a)
      .set({
        deletedAt: now,
        version: sql`${a.version}+1`,
        updatedAt: now,
        updatedBy: actorId,
      })
      .where(and(inArray(a.id, ids), isNull(a.deletedAt)));
  }

  async insertAssignments(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    rows: Array<typeof school.t.teacherAssignments.$inferInsert>,
  ) {
    if (!rows.length) return;
    await tx.insert(school.t.teacherAssignments).values(rows);
  }

  async previousAcademicYear(tx: SchoolTransaction, targetStartYear: number) {
    const rows = await tx
      .select({
        id: academicYears.id,
        startDate: academicYears.startDate,
      })
      .from(academicYears)
      .where(isNull(academicYears.deletedAt));
    return (
      rows.find(
        (row) =>
          Number(shanghaiDate(row.startDate).slice(0, 4)) ===
          targetStartYear - 1,
      ) ?? null
    );
  }

  async sourceYearAdminAssignments(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    sourceAcademicYearId: string,
  ) {
    const a = school.t.teacherAssignments;
    const p = school.t.teacherProfiles;
    const c = school.t.classes;
    return tx
      .select({
        teacherProfileId: a.teacherProfileId,
        classId: a.classId,
        subject: a.subject,
        isHead: a.isHead,
        stage: c.stage,
        entryYear: c.entryYear,
      })
      .from(a)
      .innerJoin(p, and(eq(p.id, a.teacherProfileId), isNull(p.deletedAt)))
      .innerJoin(c, and(eq(c.id, a.classId), classScopeFilter(school, scope)))
      .where(
        and(
          isNull(a.deletedAt),
          eq(a.academicYearId, sourceAcademicYearId),
          eq(a.classKind, "admin"),
          isNull(a.semesterId),
        ),
      );
  }

  async targetYearAdminAssignments(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    targetAcademicYearId: string,
  ) {
    const a = school.t.teacherAssignments;
    const c = school.t.classes;
    return tx
      .select({
        id: a.id,
        teacherProfileId: a.teacherProfileId,
        classId: a.classId,
        subject: a.subject,
        isHead: a.isHead,
      })
      .from(a)
      .innerJoin(c, and(eq(c.id, a.classId), classScopeFilter(school, scope)))
      .where(
        and(
          isNull(a.deletedAt),
          eq(a.academicYearId, targetAcademicYearId),
          eq(a.classKind, "admin"),
          isNull(a.semesterId),
        ),
      )
      .for("update");
  }
}
