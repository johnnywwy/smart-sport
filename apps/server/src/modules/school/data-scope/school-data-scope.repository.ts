import { Inject, Injectable } from "@nestjs/common";
import { and, count, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  classScopeFilter,
  type SchoolRowScope,
  studentScopeFilter,
  teachingClassScopeFilter,
} from "../../../infra/tenant/scope-filter.js";
import { teacherScopeFilter } from "../../../infra/tenant/teacher-scope-filter.js";
import { academicYears, semesters } from "../../../schema/academic.js";
import {
  departmentScopes,
  departments,
  identityScopes,
  organizations,
  schoolProfiles,
} from "../../../schema/public.js";

@Injectable()
export class SchoolDataScopeRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  async visibleRow(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    kind: "class" | "student" | "teaching-class",
    id: string,
  ) {
    const table =
      kind === "class"
        ? school.t.classes
        : kind === "student"
          ? school.t.students
          : school.t.teachingClasses;
    const filter =
      kind === "class"
        ? classScopeFilter
        : kind === "student"
          ? studentScopeFilter
          : teachingClassScopeFilter;
    return (
      (
        await school.db
          .select({ id: table.id })
          .from(table)
          .where(and(eq(table.id, id), filter(school, scope)))
          .limit(1)
      ).length > 0
    );
  }
  /** 当前学年（平台日历 is_current）：校内草稿预览的年级换算基准年。 */
  async currentYear() {
    return (
      await this.db
        .select({ id: academicYears.id, startDate: academicYears.startDate })
        .from(academicYears)
        .where(
          and(
            eq(academicYears.isCurrent, true),
            isNull(academicYears.deletedAt),
          ),
        )
        .limit(1)
    )[0];
  }
  /** 按完整行范围过滤条件数命中行政班（与列表同一口径）。 */
  async countClasses(school: SchoolDatabase, scope: SchoolRowScope) {
    const row = (
      await school.db
        .select({ value: count() })
        .from(school.t.classes)
        .where(classScopeFilter(school, scope))
    )[0];
    return row?.value ?? 0;
  }
  /** 当前学期（当前学年下 is_current）：校内实际可见的学生过滤口径需要学期。 */
  async currentSemester(academicYearId: string) {
    return (
      await this.db
        .select({ id: semesters.id })
        .from(semesters)
        .where(
          and(
            eq(semesters.academicYearId, academicYearId),
            eq(semesters.isCurrent, true),
            isNull(semesters.deletedAt),
          ),
        )
        .limit(1)
    )[0];
  }
  /** 按完整行范围过滤条件数命中学生（与学生列表同一口径）。 */
  async countStudents(school: SchoolDatabase, scope: SchoolRowScope) {
    const row = (
      await school.db
        .select({ value: count() })
        .from(school.t.students)
        .where(studentScopeFilter(school, scope))
    )[0];
    return row?.value ?? 0;
  }
  /** 按教师查看行范围数命中在岗教师（与教师列表同一过滤口径，不含已删除）。 */
  async countTeachers(school: SchoolDatabase, scope: SchoolRowScope) {
    const row = (
      await school.db
        .select({ value: count() })
        .from(school.t.teacherProfiles)
        .where(teacherScopeFilter(school, scope))
    )[0];
    return row?.value ?? 0;
  }
  async calendar(academicYearId: string, semesterId: string) {
    return (
      await this.db
        .select({ startDate: academicYears.startDate })
        .from(academicYears)
        .innerJoin(semesters, eq(semesters.academicYearId, academicYears.id))
        .where(
          and(
            eq(academicYears.id, academicYearId),
            eq(semesters.id, semesterId),
            isNull(academicYears.deletedAt),
            isNull(semesters.deletedAt),
          ),
        )
    )[0];
  }
  async profile(schoolId: string) {
    return (
      await this.db
        .select({ stageYears: schoolProfiles.stageYears })
        .from(schoolProfiles)
        .innerJoin(organizations, eq(organizations.id, schoolProfiles.schoolId))
        .where(
          and(
            eq(schoolProfiles.schoolId, schoolId),
            eq(organizations.type, "school"),
            eq(organizations.status, 1),
            isNull(organizations.deletedAt),
            isNull(schoolProfiles.deletedAt),
          ),
        )
    )[0];
  }
  async selections(
    identityId: string,
    orgId: string,
    departmentId: string | null,
    below: boolean,
  ) {
    const personal = await this.db
      .select({
        type: identityScopes.scopeType,
        value: identityScopes.scopeValue,
      })
      .from(identityScopes)
      .where(eq(identityScopes.identityId, identityId));
    const department = departmentId
      ? (
          await this.db
            .select({ path: departments.path })
            .from(departments)
            .where(
              and(
                eq(departments.id, departmentId),
                eq(departments.orgId, orgId),
                isNull(departments.deletedAt),
              ),
            )
        )[0]
      : undefined;
    const assigned = department
      ? await this.db
          .select({
            type: departmentScopes.scopeType,
            value: departmentScopes.scopeValue,
          })
          .from(departmentScopes)
          .innerJoin(
            departments,
            eq(departments.id, departmentScopes.departmentId),
          )
          .where(
            and(
              eq(departments.orgId, orgId),
              isNull(departments.deletedAt),
              below
                ? or(
                    eq(departments.path, department.path),
                    like(departments.path, `${department.path}.%`),
                  )
                : eq(departments.path, department.path),
            ),
          )
      : [];
    return { personal, department: assigned, hasDepartment: !!department };
  }
  async colleges(school: SchoolDatabase, ids: string[]) {
    if (!ids.length) return [];
    return school.db
      .select({ id: school.t.colleges.id })
      .from(school.t.colleges)
      .where(
        and(
          inArray(school.t.colleges.id, ids),
          isNull(school.t.colleges.deletedAt),
        ),
      );
  }
  async teaching(
    school: SchoolDatabase,
    identityId: string,
    userId: string,
    academicYearId: string,
    semesterId: string,
  ) {
    const { db, t } = school;
    return db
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
              sql`EXISTS (${db
                .select({ id: t.classes.id })
                .from(t.classes)
                .where(
                  and(
                    eq(t.classes.id, t.teacherAssignments.classId),
                    isNull(t.classes.deletedAt),
                  ),
                )})`,
            ),
            and(
              eq(t.teacherAssignments.classKind, "teaching"),
              eq(t.teacherAssignments.semesterId, semesterId),
              sql`EXISTS (${db
                .select({ id: t.teachingClasses.id })
                .from(t.teachingClasses)
                .where(
                  and(
                    eq(t.teachingClasses.id, t.teacherAssignments.classId),
                    eq(t.teachingClasses.academicYearId, academicYearId),
                    eq(t.teachingClasses.semesterId, semesterId),
                    isNull(t.teachingClasses.deletedAt),
                  ),
                )})`,
            ),
          ),
        ),
      );
  }
}
