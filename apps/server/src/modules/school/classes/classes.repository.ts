import { Injectable } from "@nestjs/common";
import type { ClassListQuery } from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  type SQL,
  sql,
} from "drizzle-orm";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  classScopeFilter,
  type SchoolRowScope,
} from "../../../infra/tenant/scope-filter.js";

@Injectable()
export class ClassesRepository {
  /** SQL显示名与领域年级函数使用相同学制；关键字包含字面量匹配，不解释通配符。 */
  private displayName(school: SchoolDatabase, scope: SchoolRowScope) {
    const c = school.t.classes;
    const branches: SQL[] = [];
    for (const [stage, years] of Object.entries(scope.stageYears)) {
      if (!years) continue;
      const stageCode = Number(stage) as SchoolStage;
      for (let ordinal = 1; ordinal <= years; ordinal++) {
        const entryYear = scope.academicStartYear - ordinal + 1;
        if (entryYear < 1) continue;
        const grade = calculateGrade({
          stage: stageCode,
          years,
          enrollmentYear: entryYear,
          academicStartYear: scope.academicStartYear,
        });
        branches.push(
          sql`WHEN ${c.stage} = ${stageCode} AND ${c.entryYear} = ${entryYear} THEN ${grade.name}`,
        );
      }
    }
    const grade = sql`CASE WHEN ${c.entryYear} > ${scope.academicStartYear} THEN '未入学' ${sql.join(branches, sql` `)} ELSE '已毕业' END`;
    return sql<string>`coalesce(nullif(${c.name}, ''), (${grade}) || '(' || ${c.classNo}::text || ')班')`;
  }
  /** 直接任教/学院范围内已有班级的年级，不查询范围外记录。 */
  async gradeCandidates(school: SchoolDatabase, scope: SchoolRowScope) {
    const c = school.t.classes;
    return school.db
      .selectDistinct({ stage: c.stage, entryYear: c.entryYear })
      .from(c)
      .where(classScopeFilter(school, scope));
  }
  async list(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    query: ClassListQuery,
    id?: string,
  ) {
    const { db, t } = school;
    const c = t.classes;
    const filter = and(
      classScopeFilter(school, scope),
      inArray(c.stage, Object.keys(scope.stageYears).map(Number)),
      id ? eq(c.id, id) : undefined,
      query.stage ? eq(c.stage, query.stage) : undefined,
      query.grade
        ? query.grade % 10 >
          (scope.stageYears[String(Math.floor(query.grade / 10))] ?? 0)
          ? sql`false`
          : and(
              eq(c.stage, Math.floor(query.grade / 10)),
              eq(c.entryYear, scope.academicStartYear - (query.grade % 10) + 1),
            )
        : undefined,
      query.keyword
        ? ilike(
            this.displayName(school, scope),
            `%${query.keyword.replace(/[\\%_]/g, "\\$&")}%`,
          )
        : undefined,
    );
    const total =
      (await db.select({ value: count() }).from(c).where(filter))[0]?.value ??
      0;
    const items = await db
      .select({
        id: c.id,
        stage: c.stage,
        entryYear: c.entryYear,
        classNo: c.classNo,
        name: c.name,
        status: c.status,
        version: c.version,
        college: { id: t.colleges.id, name: t.colleges.name },
        major: { id: t.majors.id, name: t.majors.name },
        studentCount: sql<number>`(SELECT count(*)::int FROM ${t.studentEnrollments} INNER JOIN ${t.students} ON ${t.students.id}=${t.studentEnrollments.studentId} WHERE ${t.studentEnrollments.classId}=${c.id} AND ${t.studentEnrollments.academicYearId}=${scope.academicYearId} AND ${t.studentEnrollments.deletedAt} IS NULL AND ${t.students.deletedAt} IS NULL AND ${t.students.status}='studying')`,
      })
      .from(c)
      .leftJoin(
        t.colleges,
        and(eq(t.colleges.id, c.collegeId), isNull(t.colleges.deletedAt)),
      )
      .leftJoin(
        t.majors,
        and(eq(t.majors.id, c.majorId), isNull(t.majors.deletedAt)),
      )
      .where(filter)
      .orderBy(asc(c.stage), asc(c.entryYear), asc(c.classNo), asc(c.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { items, total };
  }
  async allowed(school: SchoolDatabase, scope: SchoolRowScope, ids: string[]) {
    if (!ids.length) return new Set<string>();
    return new Set(
      (
        await school.db
          .select({ id: school.t.classes.id })
          .from(school.t.classes)
          .where(
            and(
              classScopeFilter(school, scope),
              inArray(school.t.classes.id, ids),
            ),
          )
      ).map((row) => row.id),
    );
  }
  async teachers(school: SchoolDatabase, scope: SchoolRowScope, ids: string[]) {
    if (!ids.length) return [];
    const { db, t } = school;
    return db
      .select({
        classId: t.classes.id,
        id: t.teacherProfiles.id,
        name: t.teacherProfiles.name,
        subject: t.teacherAssignments.subject,
        isHead: t.teacherAssignments.isHead,
      })
      .from(t.classes)
      .innerJoin(
        t.teacherAssignments,
        eq(t.teacherAssignments.classId, t.classes.id),
      )
      .innerJoin(
        t.teacherProfiles,
        eq(t.teacherProfiles.id, t.teacherAssignments.teacherProfileId),
      )
      .where(
        and(
          classScopeFilter(school, scope),
          inArray(t.classes.id, ids),
          eq(t.teacherAssignments.classKind, "admin"),
          eq(t.teacherAssignments.academicYearId, scope.academicYearId),
          isNull(t.teacherAssignments.semesterId),
          isNull(t.teacherAssignments.deletedAt),
          isNull(t.teacherProfiles.deletedAt),
        ),
      )
      .orderBy(
        asc(t.teacherProfiles.name),
        asc(t.teacherProfiles.id),
        asc(t.teacherAssignments.subject),
      );
  }
}
