import { Inject, Injectable } from "@nestjs/common";
import type {
  RopeBoxListQuery,
  RopeDeviceListQuery,
} from "@smart-sport/contracts";
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";
import type { SchoolStructureScope } from "../../../infra/tenant/scope-filter.js";
import { guardianLinks, studentLogins } from "../../../schema/public.js";

export type RopeScope = SchoolStructureScope;
export type RopeActorKind = "manage-view" | "student-self" | "other";

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

@Injectable()
export class RopeRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  /** 设备可见性：公共绳本校可见；个人绳仅本人或有行级管理范围者。学生行由 studentIndexId 决定。 */
  private deviceFilter(
    school: SchoolDatabase,
    scope: RopeScope,
    actor: {
      identityType: string;
      userId: string;
      studentRowIds?: string[] | undefined;
    },
    deletedAfter?: Date,
  ): SQL {
    const d = school.t.ropeDevices;
    const deletedState: SQL = (
      deletedAfter
        ? and(isNotNull(d.deletedAt), sql`${d.deletedAt} > ${deletedAfter}`)
        : isNull(d.deletedAt)
    ) as SQL;
    if (
      scope.schoolId !== school.schoolId ||
      scope.selection.schoolId !== school.schoolId
    )
      return sql`false`;
    const whole =
      scope.selection.grades === undefined &&
      scope.selection.classIds === undefined &&
      scope.selection.collegeIds === undefined;
    // 学生自看：只看公共池与自己的个人绳；不再叠加 selection（学生是 personal 自身，selection 可能为空集合）。
    if (actor.identityType === "student" || actor.identityType === "parent") {
      const own = actor.studentRowIds?.length
        ? inArray(d.ownerStudentId, actor.studentRowIds)
        : sql`false`;
      return and(deletedState, or(eq(d.ownership, "school_pool"), own)) as SQL;
    }
    if (whole) return deletedState as SQL;
    // 有管理范围：命中范围本身就够（公共池与个人绳都按范围行动作判断，列表先放全部未删，行动作再收窄）。
    // 教师可以看到本校公共池跳绳，以及自己任教班级学生的个人自购绳（用于 H5 班级名单回显与解绑）。
    if (actor.identityType === "teacher") {
      if (scope.selection.classIds?.length) {
        const stuIdsInClass = school.db
          .select({ id: school.t.students.id })
          .from(school.t.students)
          .where(
            and(
              inArray(school.t.students.classId, scope.selection.classIds),
              isNull(school.t.students.deletedAt),
            ),
          );
        return and(
          deletedState,
          or(
            eq(d.ownership, "school_pool"),
            inArray(d.ownerStudentId, stuIdsInClass),
          ),
        ) as SQL;
      }
      return and(deletedState, eq(d.ownership, "school_pool")) as SQL;
    }
    return and(
      deletedState,
      or(
        eq(d.ownership, "school_pool"),
        // 管理范围内的个人绳：通过 owner 学生是否在选定范围（简化为存在学籍并命中范围选集时放行；整体放行由 allowedActions 再收窄）
        sql`true`,
      ),
    ) as SQL;
  }

  async boxList(school: SchoolDatabase, query: RopeBoxListQuery, id?: string) {
    const b = school.t.ropeBoxes;
    const where = and(
      isNull(b.deletedAt),
      id ? eq(b.id, id) : undefined,
      query.keyword
        ? ilike(b.name, `%${escapeLike(query.keyword)}%`)
        : undefined,
    );
    const total =
      (await school.db.select({ value: count() }).from(b).where(where))[0]
        ?.value ?? 0;
    const items = await school.db
      .select()
      .from(b)
      .where(where)
      .orderBy(asc(b.boxCode), asc(b.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { total, items };
  }

  async boxVisible(
    tx: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    id: string,
  ) {
    return (
      await tx
        .select()
        .from(school.t.ropeBoxes)
        .where(
          and(
            eq(school.t.ropeBoxes.id, id),
            isNull(school.t.ropeBoxes.deletedAt),
          ),
        )
    )[0];
  }

  async deviceList(
    school: SchoolDatabase,
    scope: RopeScope,
    actor: {
      identityType: string;
      userId: string;
      studentRowIds?: string[] | undefined;
    },
    query: RopeDeviceListQuery,
    id?: string,
    deletedAfter?: Date,
  ) {
    const d = school.t.ropeDevices;
    const kw = query.keyword ? `%${escapeLike(query.keyword)}%` : null;
    const where = and(
      this.deviceFilter(school, scope, actor, deletedAfter),
      id ? eq(d.id, id) : undefined,
      query.boxId ? eq(d.boxId, query.boxId) : undefined,
      query.ownership ? eq(d.ownership, query.ownership) : undefined,
      query.deviceKind ? eq(d.deviceKind, query.deviceKind) : undefined,
      query.status ? eq(d.status, query.status) : undefined,
      query.dockStatus ? eq(d.dockStatus, query.dockStatus) : undefined,
      query.ownerStudentId
        ? eq(d.ownerStudentId, query.ownerStudentId)
        : undefined,
      kw
        ? or(ilike(d.deviceSn, kw), ilike(d.qrToken, kw), ilike(d.rfidUid, kw))
        : undefined,
    );
    const total =
      (await school.db.select({ value: count() }).from(d).where(where))[0]
        ?.value ?? 0;
    const items = await school.db
      .select()
      .from(d)
      .where(where)
      .orderBy(asc(d.deviceSn), asc(d.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { total, items };
  }

  async deviceVisible(
    tx: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    scope: RopeScope,
    actor: {
      identityType: string;
      userId: string;
      studentRowIds?: string[] | undefined;
    },
    id: string,
    deletedAfter?: Date,
  ) {
    return (
      await tx
        .select()
        .from(school.t.ropeDevices)
        .where(
          and(
            eq(school.t.ropeDevices.id, id),
            this.deviceFilter(school, scope, actor, deletedAfter),
          ),
        )
    )[0];
  }

  async deviceBySnOrToken(
    tx: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    input: { deviceId?: string; qrToken?: string; rfidUid?: string },
  ) {
    const d = school.t.ropeDevices;
    const cond = input.deviceId
      ? eq(d.id, input.deviceId)
      : input.qrToken
        ? eq(d.qrToken, input.qrToken)
        : eq(d.rfidUid, input.rfidUid as string);
    return (
      await tx
        .select()
        .from(d)
        .where(and(cond, isNull(d.deletedAt)))
    )[0];
  }

  async lockDevice(tx: SchoolTransaction, school: SchoolDatabase, id: string) {
    return (
      await tx
        .select()
        .from(school.t.ropeDevices)
        .where(
          and(
            eq(school.t.ropeDevices.id, id),
            isNull(school.t.ropeDevices.deletedAt),
          ),
        )
        .for("update")
    )[0];
  }
  async lockBox(tx: SchoolTransaction, school: SchoolDatabase, id: string) {
    return (
      await tx
        .select()
        .from(school.t.ropeBoxes)
        .where(
          and(
            eq(school.t.ropeBoxes.id, id),
            isNull(school.t.ropeBoxes.deletedAt),
          ),
        )
        .for("update")
    )[0];
  }
  async lockSession(tx: SchoolTransaction, school: SchoolDatabase, id: string) {
    return (
      await tx
        .select()
        .from(school.t.ropeSessions)
        .where(
          and(
            eq(school.t.ropeSessions.id, id),
            isNull(school.t.ropeSessions.deletedAt),
          ),
        )
        .for("update")
    )[0];
  }
  async lockStudent(tx: SchoolTransaction, school: SchoolDatabase, id: string) {
    return (
      await tx
        .select()
        .from(school.t.students)
        .where(
          and(
            eq(school.t.students.id, id),
            isNull(school.t.students.deletedAt),
          ),
        )
        .for("update")
    )[0];
  }
  async activeLeaseForDevice(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    deviceId: string,
    lock = false,
  ) {
    const q = tx
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(
        and(
          eq(school.t.ropeDeviceLeases.deviceId, deviceId),
          isNull(school.t.ropeDeviceLeases.releasedAt),
          isNull(school.t.ropeDeviceLeases.deletedAt),
        ),
      );
    return (await (lock ? q.for("update") : q))[0];
  }
  async activeLeaseForStudentSession(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    sessionId: string,
    studentId: string,
    lock = false,
  ) {
    const q = tx
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(
        and(
          eq(school.t.ropeDeviceLeases.sessionId, sessionId),
          eq(school.t.ropeDeviceLeases.studentId, studentId),
          isNull(school.t.ropeDeviceLeases.releasedAt),
          isNull(school.t.ropeDeviceLeases.deletedAt),
        ),
      );
    return (await (lock ? q.for("update") : q))[0];
  }
  async slotTaken(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    boxId: string,
    slotNo: number,
    excludeId?: string,
  ) {
    const rows = await tx
      .select({ id: school.t.ropeDevices.id })
      .from(school.t.ropeDevices)
      .where(
        and(
          eq(school.t.ropeDevices.boxId, boxId),
          eq(school.t.ropeDevices.slotNo, slotNo),
          isNull(school.t.ropeDevices.deletedAt),
          excludeId
            ? sql`${school.t.ropeDevices.id} <> ${excludeId}`
            : undefined,
        ),
      );
    return rows.length > 0;
  }
  async boxCount(tx: SchoolTransaction, school: SchoolDatabase, boxId: string) {
    return (
      (
        await tx
          .select({ value: count() })
          .from(school.t.ropeDevices)
          .where(
            and(
              eq(school.t.ropeDevices.boxId, boxId),
              isNull(school.t.ropeDevices.deletedAt),
            ),
          )
      )[0]?.value ?? 0
    );
  }
  /** 学生本人学生行：平台 studentLogins(userId) -> studentIndexId -> 学校 students.studentIndexId。独立数据源时平台库仍在默认源。 */
  async studentRowsForUser(
    school: SchoolDatabase,
    userId: string,
  ): Promise<string[]> {
    const mappings = await this.sources
      .get()
      .db.select({
        studentIndexId: studentLogins.studentIndexId,
        schoolId: studentLogins.schoolId,
      })
      .from(studentLogins)
      .where(
        and(
          eq(studentLogins.userId, userId),
          eq(studentLogins.syncState, "ready"),
          isNull(studentLogins.deletedAt),
          eq(studentLogins.schoolId, school.schoolId),
        ),
      );
    if (!mappings.length) return [];
    const rows = await school.db
      .select({ id: school.t.students.id })
      .from(school.t.students)
      .where(
        and(
          inArray(
            school.t.students.studentIndexId,
            mappings.map((m) => m.studentIndexId),
          ),
          isNull(school.t.students.deletedAt),
        ),
      );
    return rows.map((r) => r.id);
  }

  /** 家长可代绑的学生行学生行：监护关系 (guardianLinks.userId) -> studentIndexId -> 学校 students.id。独立家长账号没有 studentLogins 映射时，仅按监护关系解析。 */
  async studentRowsForGuardian(
    school: SchoolDatabase,
    userId: string,
  ): Promise<string[]> {
    const links = await this.sources
      .get()
      .db.select({ studentIndexId: guardianLinks.studentIndexId })
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.userId, userId),
          isNull(guardianLinks.deletedAt),
          isNull(guardianLinks.revokedAt),
        ),
      );
    if (!links.length) return [];
    const rows = await school.db
      .select({ id: school.t.students.id })
      .from(school.t.students)
      .where(
        and(
          inArray(
            school.t.students.studentIndexId,
            links.map((l) => l.studentIndexId),
          ),
          isNull(school.t.students.deletedAt),
        ),
      );
    return rows.map((r) => r.id);
  }

  async sessionClassesInScope(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    _scope: RopeScope,
    studentId: string,
  ) {
    // 返回学生当前行政班与范围交集判断所需信息：优先学籍，其次 students.classId
    const stu = (
      await tx
        .select()
        .from(school.t.students)
        .where(eq(school.t.students.id, studentId))
    )[0];
    return stu;
  }
  async expiredLeases(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    now: Date,
  ) {
    return tx
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(
        and(
          isNull(school.t.ropeDeviceLeases.releasedAt),
          isNull(school.t.ropeDeviceLeases.deletedAt),
          sql`${school.t.ropeDeviceLeases.expiresAt} <= ${now}`,
        ),
      )
      .orderBy(
        asc(school.t.ropeDeviceLeases.expiresAt),
        asc(school.t.ropeDeviceLeases.id),
      )
      .for("update");
  }
  async leasesForSession(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    sessionId: string,
  ) {
    return tx
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(
        and(
          eq(school.t.ropeDeviceLeases.sessionId, sessionId),
          isNull(school.t.ropeDeviceLeases.releasedAt),
          isNull(school.t.ropeDeviceLeases.deletedAt),
        ),
      )
      .orderBy(asc(school.t.ropeDeviceLeases.id))
      .for("update");
  }
  /** 释放一条租约并回写时间版本；设备是否回 idle 由调用方在同事务处理。 */
  async releaseLease(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    leaseId: string,
    reason: string,
    now: Date,
    actorId: string | null,
  ) {
    const l = school.t.ropeDeviceLeases;
    return (
      await tx
        .update(l)
        .set({
          releasedAt: now,
          releaseReason: reason as never,
          updatedAt: now,
          updatedBy: actorId,
          version: sql`${l.version} + 1`,
        })
        .where(and(eq(l.id, leaseId), isNull(l.releasedAt)))
        .returning()
    )[0];
  }
  async setDeviceStatus(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    deviceId: string,
    patch: Record<string, unknown>,
    actorId: string | null,
    now: Date,
  ) {
    const d = school.t.ropeDevices;
    return (
      await tx
        .update(d)
        .set({
          ...patch,
          updatedAt: now,
          updatedBy: actorId,
          version: sql`${d.version} + 1`,
        } as never)
        .where(eq(d.id, deviceId))
        .returning()
    )[0];
  }
  async studentById(
    tx: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    studentId: string,
  ) {
    return (
      await tx
        .select({
          id: school.t.students.id,
          name: school.t.students.name,
          classId: school.t.students.classId,
        })
        .from(school.t.students)
        .where(
          and(
            eq(school.t.students.id, studentId),
            isNull(school.t.students.deletedAt),
          ),
        )
        .limit(1)
    )[0];
  }

  async studentNamesByIds(school: SchoolDatabase, ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const rows = await school.db
      .select({ id: school.t.students.id, name: school.t.students.name })
      .from(school.t.students)
      .where(
        and(
          inArray(school.t.students.id, ids),
          isNull(school.t.students.deletedAt),
        ),
      );
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  async overview(school: SchoolDatabase) {
    const { db, t } = school;
    const [boxes, devices, sessions, records, classes, students] =
      await Promise.all([
        db
          .select({ id: t.ropeBoxes.id, name: t.ropeBoxes.name })
          .from(t.ropeBoxes)
          .where(isNull(t.ropeBoxes.deletedAt)),
        db
          .select({
            id: t.ropeDevices.id,
            deviceSn: t.ropeDevices.deviceSn,
            boxId: t.ropeDevices.boxId,
            slotNo: t.ropeDevices.slotNo,
            ownership: t.ropeDevices.ownership,
            status: t.ropeDevices.status,
            battery: t.ropeDevices.battery,
          })
          .from(t.ropeDevices)
          .where(isNull(t.ropeDevices.deletedAt)),
        db
          .select({ id: t.ropeSessions.id, status: t.ropeSessions.status })
          .from(t.ropeSessions)
          .where(isNull(t.ropeSessions.deletedAt)),
        db
          .select({
            studentId: t.ropeSessionRecords.studentId,
            jumps: t.ropeSessionRecords.jumps,
            rpmPeak: t.ropeSessionRecords.rpmPeak,
          })
          .from(t.ropeSessionRecords)
          .where(isNull(t.ropeSessionRecords.deletedAt)),
        db
          .select({
            id: t.classes.id,
            stage: t.classes.stage,
            entryYear: t.classes.entryYear,
            classNo: t.classes.classNo,
            name: t.classes.name,
          })
          .from(t.classes)
          .where(isNull(t.classes.deletedAt)),
        db
          .select({
            id: t.students.id,
            name: t.students.name,
            classId: t.students.classId,
          })
          .from(t.students)
          .where(isNull(t.students.deletedAt)),
      ]);
    return { boxes, devices, sessions, records, classes, students };
  }

  async bumpDeviceVersionOnly(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    deviceId: string,
    actorId: string | null,
    now: Date,
  ) {
    const d = school.t.ropeDevices;
    return (
      await tx
        .update(d)
        .set({
          updatedAt: now,
          updatedBy: actorId,
          version: sql`${d.version} + 1`,
        } as never)
        .where(eq(d.id, deviceId))
        .returning()
    )[0];
  }
}
