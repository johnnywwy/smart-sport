import { Injectable } from "@nestjs/common";
import type {
  AssignmentListQuery,
  TeacherListQuery,
} from "@smart-sport/contracts";
import { and, asc, count, eq, ilike } from "drizzle-orm";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import type { SchoolRowScope } from "../../../infra/tenant/scope-filter.js";
import {
  assignmentScopeFilter,
  teacherScopeFilter,
} from "../../../infra/tenant/teacher-scope-filter.js";

@Injectable()
export class TeachersRepository {
  async profileByIdentity(school: SchoolDatabase, identityId: string) {
    return (
      await school.db
        .select()
        .from(school.t.teacherProfiles)
        .where(eq(school.t.teacherProfiles.identityId, identityId))
    )[0];
  }
  async insertProfile(
    school: SchoolDatabase,
    input: typeof school.t.teacherProfiles.$inferInsert,
  ) {
    return (
      await school.db.insert(school.t.teacherProfiles).values(input).returning()
    )[0];
  }
  async teachers(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    query: TeacherListQuery,
    id?: string,
  ) {
    const { db, t } = school;
    const p = t.teacherProfiles;
    const filter = and(
      teacherScopeFilter(school, scope),
      id ? eq(p.id, id) : undefined,
      query.keyword
        ? ilike(p.name, `%${query.keyword.replace(/[\\%_]/g, "\\$&")}%`)
        : undefined,
    );
    const total =
      (await db.select({ value: count() }).from(p).where(filter))[0]?.value ??
      0;
    const items = await db
      .select({
        id: p.id,
        name: p.name,
        gender: p.gender,
        phoneEnc: p.phoneEnc,
        version: p.version,
      })
      .from(p)
      .where(filter)
      .orderBy(asc(p.name), asc(p.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { items, total };
  }
  async assignments(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    query: AssignmentListQuery,
  ) {
    const { db, t } = school;
    const a = t.teacherAssignments,
      c = t.classes,
      tc = t.teachingClasses;
    const filter = and(
      assignmentScopeFilter(school, scope),
      query.teacherId
        ? eq(a.teacherProfileId, query.teacherId.toLowerCase())
        : undefined,
      query.classKind ? eq(a.classKind, query.classKind) : undefined,
    );
    const total =
      (await db.select({ value: count() }).from(a).where(filter))[0]?.value ??
      0;
    const items = await db
      .select({
        id: a.id,
        teacherId: a.teacherProfileId,
        teacherName: t.teacherProfiles.name,
        classKind: a.classKind,
        classId: a.classId,
        academicYearId: a.academicYearId,
        semesterId: a.semesterId,
        subject: a.subject,
        isHead: a.isHead,
        version: a.version,
        stage: c.stage,
        entryYear: c.entryYear,
        classNo: c.classNo,
        adminName: c.name,
        teachingName: tc.name,
      })
      .from(a)
      .innerJoin(
        t.teacherProfiles,
        eq(t.teacherProfiles.id, a.teacherProfileId),
      )
      .leftJoin(c, and(eq(a.classKind, "admin"), eq(c.id, a.classId)))
      .leftJoin(tc, and(eq(a.classKind, "teaching"), eq(tc.id, a.classId)))
      .where(filter)
      .orderBy(
        asc(t.teacherProfiles.name),
        asc(a.teacherProfileId),
        asc(a.classKind),
        asc(a.classId),
        asc(a.subject),
        asc(a.id),
      )
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { items, total };
  }
}
