import { Inject, Injectable } from "@nestjs/common";
import type {
  AssignmentListQuery,
  TeacherListQuery,
} from "@smart-sport/contracts";
import { and, asc, count, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";
import type { SchoolRowScope } from "../../../infra/tenant/scope-filter.js";
import {
  assignmentScopeFilter,
  deletedTeacherScopeFilter,
  teacherScopeFilter,
} from "../../../infra/tenant/teacher-scope-filter.js";

@Injectable()
export class TeachersRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }
  async allowedTeachers(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    ids: string[],
    deletedAfter?: Date,
  ) {
    if (!ids.length) return new Set<string>();
    const rows = await school.db
      .select({ id: school.t.teacherProfiles.id })
      .from(school.t.teacherProfiles)
      .where(
        and(
          inArray(school.t.teacherProfiles.id, ids),
          deletedAfter
            ? deletedTeacherScopeFilter(school, scope, deletedAfter)
            : teacherScopeFilter(school, scope),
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
        .select({ id: school.t.teacherProfiles.id })
        .from(school.t.teacherProfiles)
        .where(
          and(
            eq(school.t.teacherProfiles.id, id),
            deletedAfter
              ? deletedTeacherScopeFilter(school, scope, deletedAfter)
              : teacherScopeFilter(school, scope),
          ),
        )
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
        .from(school.t.teacherProfiles)
        .where(
          and(
            eq(school.t.teacherProfiles.id, id),
            deletedAfter
              ? deletedTeacherScopeFilter(school, scope, deletedAfter)
              : teacherScopeFilter(school, scope),
          ),
        )
        .for("update")
    )[0];
  }
  async updateProfile(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    actorId: string,
    changes: {
      name?: string;
      gender?: number;
      phoneEnc?: string | null;
      phoneHash?: string | null;
    },
  ) {
    const p = school.t.teacherProfiles;
    return (
      await tx
        .update(p)
        .set({
          ...changes,
          version: sql`${p.version}+1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(and(eq(p.id, id), eq(p.version, version), isNull(p.deletedAt)))
        .returning()
    )[0];
  }
  async softDeleteProfile(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
    version: number,
    actorId: string,
  ) {
    const p = school.t.teacherProfiles;
    const now = new Date();
    return (
      await tx
        .update(p)
        .set({
          deletedAt: now,
          version: sql`${p.version}+1`,
          updatedAt: now,
          updatedBy: actorId,
        })
        .where(and(eq(p.id, id), eq(p.version, version), isNull(p.deletedAt)))
        .returning()
    )[0];
  }
  async restoreProfile(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    version: number,
    actorId: string,
    deletedAfter: Date,
  ) {
    const p = school.t.teacherProfiles;
    const now = new Date();
    return (
      await tx
        .update(p)
        .set({
          deletedAt: null,
          version: sql`${p.version}+1`,
          updatedAt: now,
          updatedBy: actorId,
        })
        .where(
          and(
            eq(p.id, id),
            eq(p.version, version),
            deletedTeacherScopeFilter(school, scope, deletedAfter),
          ),
        )
        .returning()
    )[0];
  }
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
    deletedAfter?: Date,
  ) {
    const { db, t } = school;
    const p = t.teacherProfiles;
    const filter = and(
      deletedAfter
        ? deletedTeacherScopeFilter(school, scope, deletedAfter)
        : teacherScopeFilter(school, scope),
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
        deletedAt: p.deletedAt,
      })
      .from(p)
      .where(filter)
      .orderBy(asc(p.name), asc(p.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return {
      items: items.map((row) => ({
        ...row,
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      })),
      total,
    };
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
