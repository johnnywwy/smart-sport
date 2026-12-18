import { Inject, Injectable } from "@nestjs/common";
import {
  type RopeSessionListQuery,
  type RopeTelemetry,
  schoolStageYearsSchema,
} from "@smart-sport/contracts";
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
  ilike,
  inArray,
  isNull,
  type SQL,
} from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import type { SchoolTransaction } from "../../../infra/tenant/school-write.repository.js";
import { classScopeFilter } from "../../../infra/tenant/scope-filter.js";
import { academicYears } from "../../../schema/academic.js";
import { schoolProfiles } from "../../../schema/public.js";
import type { RopeScope } from "./rope.repository.js";

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

/**
 * 场次行可见性：学生本人看本班场次；管理身份按其跳绳范围（whole/classIds/grades/collegeIds）
 * 与场次 classIds 的交集判断。wholeSchool 直接放行本校全部场次。
 */
export function sessionInScope(
  school: SchoolDatabase,
  scope: Pick<RopeScope, "schoolId" | "selection">,
  classIds: readonly string[] | null | undefined,
): boolean {
  if (
    scope.schoolId !== school.schoolId ||
    scope.selection.schoolId !== school.schoolId
  )
    return false;
  const sel = scope.selection;
  if (
    sel.grades === undefined &&
    sel.classIds === undefined &&
    sel.collegeIds === undefined
  )
    return true;
  if (!classIds?.length) return false;
  const allowed = new Set<string>(sel.classIds ?? []);
  if (allowed.size && classIds.some((id) => allowed.has(id))) return true;
  // 年级/学院范围需要行政班行对照；这里只做 classIds 直命中，带行政班信息时由调用方补年级判断。
  void allowed;
  return false;
}

@Injectable()
export class RopeSessionRepository {
  constructor(
    @Inject(DataSourceRegistry) private readonly sources: DataSourceRegistry,
  ) {}

  private sessionFilter(school: SchoolDatabase, _scope: RopeScope): SQL {
    // 列表层只过滤删除状态与范围学校；班级交集在服务层按行政班表逐行收窄，避免 SQL 里拼年级口径漂移。
    void _scope;
    const s = school.t.ropeSessions;
    return and(isNull(s.deletedAt)) as SQL;
  }

  async sessionList(
    school: SchoolDatabase,
    _scope: RopeScope,
    query: RopeSessionListQuery,
    id?: string,
  ) {
    const s = school.t.ropeSessions;
    const where = and(
      this.sessionFilter(school, _scope),
      id ? eq(s.id, id) : undefined,
      query.keyword
        ? ilike(s.title, `%${escapeLike(query.keyword)}%`)
        : undefined,
      query.status ? eq(s.status, query.status) : undefined,
      query.academicYearId
        ? eq(s.academicYearId, query.academicYearId)
        : undefined,
      query.semesterId ? eq(s.semesterId, query.semesterId) : undefined,
    );
    const total =
      (await school.db.select({ value: count() }).from(s).where(where))[0]
        ?.value ?? 0;
    const items = await school.db
      .select()
      .from(s)
      .where(where)
      .orderBy(desc(s.createdAt), asc(s.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { total, items };
  }

  async sessionVisible(
    db: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    _scope: RopeScope,
    id: string,
  ) {
    const s = school.t.ropeSessions;
    return (
      await db
        .select()
        .from(s)
        .where(and(eq(s.id, id), isNull(s.deletedAt)))
    )[0];
  }

  async lockSession(tx: SchoolTransaction, school: SchoolDatabase, id: string) {
    const s = school.t.ropeSessions;
    return (
      await tx
        .select()
        .from(s)
        .where(and(eq(s.id, id), isNull(s.deletedAt)))
        .for("update")
    )[0];
  }

  /** 战报导出按 publish 动作的范围核验本校参赛场次，不扩大为全校可见。 */
  async reportSessionVisible(
    school: SchoolDatabase,
    scope: Pick<RopeScope, "schoolId" | "selection" | "stageYears">,
    id: string,
  ) {
    const session = await this.sessionVisible(school.db, school, scope, id);
    if (!session) return undefined;
    if (sessionInScope(school, scope, session.classIds)) return session;
    if (!session.classIds.length) return undefined;
    const [year] = await this.sources
      .get()
      .db.select({ startDate: academicYears.startDate })
      .from(academicYears)
      .where(
        and(
          eq(academicYears.id, session.academicYearId),
          isNull(academicYears.deletedAt),
        ),
      );
    if (!year) return undefined;
    const c = school.t.classes;
    const rows = await school.db
      .select({ id: c.id })
      .from(c)
      .where(
        and(
          inArray(c.id, session.classIds),
          classScopeFilter(school, {
            ...scope,
            academicYearId: session.academicYearId,
            semesterId: session.semesterId,
            academicStartYear: Number(shanghaiDate(year.startDate).slice(0, 4)),
            teachingClassIds: [],
          }),
        ),
      )
      .limit(1);
    return rows.length ? session : undefined;
  }

  async lockStudent(tx: SchoolTransaction, school: SchoolDatabase, id: string) {
    const st = school.t.students;
    return (
      await tx
        .select()
        .from(st)
        .where(and(eq(st.id, id), isNull(st.deletedAt)))
        .for("update")
    )[0];
  }

  async lockAttendance(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    sessionId: string,
    studentId: string,
  ) {
    const a = school.t.ropeSessionAttendances;
    return (
      await tx
        .select()
        .from(a)
        .where(
          and(
            eq(a.sessionId, sessionId),
            eq(a.studentId, studentId),
            isNull(a.deletedAt),
          ),
        )
        .for("update")
    )[0];
  }

  async attendanceList(
    school: SchoolDatabase,
    sessionId: string,
    query: { page: number; pageSize: number },
  ) {
    const a = school.t.ropeSessionAttendances;
    const where = and(eq(a.sessionId, sessionId), isNull(a.deletedAt));
    const total =
      (await school.db.select({ value: count() }).from(a).where(where))[0]
        ?.value ?? 0;
    const items = await school.db
      .select()
      .from(a)
      .where(where)
      .orderBy(asc(a.createdAt), asc(a.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { total, items };
  }

  async attendanceVisible(
    db: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    sessionId: string,
    studentId: string,
  ) {
    const a = school.t.ropeSessionAttendances;
    return (
      await db
        .select()
        .from(a)
        .where(
          and(
            eq(a.sessionId, sessionId),
            eq(a.studentId, studentId),
            isNull(a.deletedAt),
          ),
        )
    )[0];
  }

  async lockRecord(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    sessionId: string,
    studentId: string,
  ) {
    const r = school.t.ropeSessionRecords;
    return (
      await tx
        .select()
        .from(r)
        .where(
          and(
            eq(r.sessionId, sessionId),
            eq(r.studentId, studentId),
            isNull(r.deletedAt),
          ),
        )
        .for("update")
    )[0];
  }

  async recordVisible(
    db: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    sessionId: string,
    studentId: string,
  ) {
    const r = school.t.ropeSessionRecords;
    return (
      await db
        .select()
        .from(r)
        .where(
          and(
            eq(r.sessionId, sessionId),
            eq(r.studentId, studentId),
            isNull(r.deletedAt),
          ),
        )
    )[0];
  }

  async recordList(
    school: SchoolDatabase,
    sessionId: string,
    query: { page: number; pageSize: number; keyword?: string },
  ) {
    const r = school.t.ropeSessionRecords;
    const st = school.t.students;
    const where = and(eq(r.sessionId, sessionId), isNull(r.deletedAt));
    const total =
      (await school.db.select({ value: count() }).from(r).where(where))[0]
        ?.value ?? 0;
    const items = await school.db
      .select({ record: r, studentName: st.name })
      .from(r)
      .innerJoin(st, eq(st.id, r.studentId))
      .where(
        and(
          where,
          query.keyword
            ? ilike(st.name, `%${escapeLike(query.keyword)}%`)
            : undefined,
        ),
      )
      .orderBy(desc(r.jumps), asc(r.studentId))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { total, items };
  }

  async allRecords(school: SchoolDatabase, sessionId: string) {
    const r = school.t.ropeSessionRecords;
    return school.db
      .select()
      .from(r)
      .where(and(eq(r.sessionId, sessionId), isNull(r.deletedAt)))
      .orderBy(desc(r.jumps), asc(r.studentId));
  }

  async allAttendances(school: SchoolDatabase, sessionId: string) {
    const a = school.t.ropeSessionAttendances;
    return school.db
      .select()
      .from(a)
      .where(and(eq(a.sessionId, sessionId), isNull(a.deletedAt)))
      .orderBy(asc(a.createdAt), asc(a.id));
  }

  async countsBySession(school: SchoolDatabase, sessionIds: readonly string[]) {
    const empty = { attendance: 0, present: 0, records: 0 };
    if (!sessionIds.length) return new Map<string, typeof empty>();
    const a = school.t.ropeSessionAttendances;
    const r = school.t.ropeSessionRecords;
    const [attendanceRows, recordRows] = await Promise.all([
      school.db
        .select({ sessionId: a.sessionId, status: a.status })
        .from(a)
        .where(and(inArray(a.sessionId, [...sessionIds]), isNull(a.deletedAt))),
      school.db
        .select({ sessionId: r.sessionId })
        .from(r)
        .where(and(inArray(r.sessionId, [...sessionIds]), isNull(r.deletedAt))),
    ]);
    const map = new Map<string, typeof empty>();
    for (const id of sessionIds) map.set(id, { ...empty });
    for (const row of attendanceRows) {
      const item = map.get(row.sessionId);
      if (!item) continue;
      item.attendance += 1;
      if (row.status === "present" || row.status === "late") item.present += 1;
    }
    for (const row of recordRows) {
      const item = map.get(row.sessionId);
      if (item) item.records += 1;
    }
    return map;
  }

  async classRows(
    db: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    classIds: readonly string[],
  ) {
    if (!classIds.length) return [];
    const c = school.t.classes;
    const tc = school.t.teachingClasses;
    const publicDb = this.sources.get().db;
    const [adminRows, teachingRows, profileRows, yearRows] = await Promise.all([
      db
        .select()
        .from(c)
        .where(and(inArray(c.id, [...classIds]), isNull(c.deletedAt))),
      db
        .select({ id: tc.id, name: tc.name })
        .from(tc)
        .where(and(inArray(tc.id, [...classIds]), isNull(tc.deletedAt))),
      publicDb
        .select({ stageYears: schoolProfiles.stageYears })
        .from(schoolProfiles)
        .where(
          and(
            eq(schoolProfiles.schoolId, school.schoolId),
            isNull(schoolProfiles.deletedAt),
          ),
        )
        .limit(1),
      publicDb
        .select({ startDate: academicYears.startDate })
        .from(academicYears)
        .where(
          and(
            eq(academicYears.isCurrent, true),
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

    const formattedAdmin = adminRows.map((r) => {
      if (r.name) return r;
      const years = parsedStageYears.success
        ? (parsedStageYears.data as Record<string, number | undefined>)[
            String(r.stage)
          ]
        : undefined;
      const computedName =
        years && academicStartYear
          ? `${
              calculateGrade({
                stage: r.stage as SchoolStage,
                years,
                enrollmentYear: r.entryYear,
                academicStartYear,
              }).name
            }(${r.classNo})班`
          : `${r.entryYear}级(${r.classNo})班`;
      return { ...r, name: computedName };
    });

    const adminIds = new Set(formattedAdmin.map((r) => r.id));
    const syntheticTeaching = teachingRows
      .filter((r) => !adminIds.has(r.id))
      .map((r) => ({
        id: r.id,
        name: r.name,
        stage: 0,
        entryYear: 0,
        classNo: 0,
        collegeId: null,
      }));
    return [...formattedAdmin, ...syntheticTeaching];
  }

  async studentClassIds(
    db: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    studentIds: readonly string[],
  ) {
    if (!studentIds.length) return [];
    const st = school.t.students;
    return db
      .select({ id: st.id, classId: st.classId })
      .from(st)
      .where(inArray(st.id, [...studentIds]));
  }

  async studentRows(
    db: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    studentIds: readonly string[],
  ) {
    if (!studentIds.length) return [];
    const st = school.t.students;
    return db
      .select()
      .from(st)
      .where(and(inArray(st.id, [...studentIds]), isNull(st.deletedAt)))
      .for("update");
  }

  async studentsByIds(school: SchoolDatabase, studentIds: readonly string[]) {
    if (!studentIds.length) return [];
    const st = school.t.students;
    return school.db
      .select()
      .from(st)
      .where(and(inArray(st.id, [...studentIds]), isNull(st.deletedAt)));
  }

  async lockRecordsForSession(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    sessionId: string,
  ) {
    const r = school.t.ropeSessionRecords;
    return tx
      .select()
      .from(r)
      .where(and(eq(r.sessionId, sessionId), isNull(r.deletedAt)))
      .for("update");
  }

  /** 计数单调合并：jumps/trips/duration 只增不减，rpm 取最新上报（非空时覆盖），电量只更新设备广播不落记录主字段。 */
  mergeTelemetry(
    existing:
      | {
          jumps: number;
          trips: number;
          durationSec: number;
          rpmAvg: number | null;
          rpmPeak: number | null;
          deviceId: string | null;
        }
      | undefined,
    input: RopeTelemetry,
  ) {
    if (!existing) {
      return {
        jumps: input.jumps,
        trips: input.trips,
        durationSec: input.durationSec ?? 0,
        rpmAvg: input.rpmAvg ?? null,
        rpmPeak: input.rpmPeak ?? null,
        deviceId: input.deviceId ?? null,
      };
    }
    return {
      jumps: Math.max(existing.jumps, input.jumps),
      trips: Math.max(existing.trips, input.trips),
      durationSec: Math.max(existing.durationSec, input.durationSec ?? 0),
      rpmAvg: input.rpmAvg ?? existing.rpmAvg,
      rpmPeak: input.rpmPeak ?? existing.rpmPeak,
      deviceId: input.deviceId ?? existing.deviceId,
    };
  }

  touchSources() {
    return this.sources;
  }
}
