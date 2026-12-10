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
import {
  dictItems,
  identities,
  identityRoles,
  roles,
  studentLogins,
  users,
} from "../../../schema/public.js";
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

  /**
   * 批量生成候选（T-207）：当前学年范围内在读学生行，含其索引与已有账号。
   * 索引行在调用方事务内已由 lockIndexById 锁定后回填；这里只读现查。
   */
  async listAccountCandidates(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    classId?: string,
  ) {
    const s = school.t.students;
    const effectiveClassId = sql<string>`COALESCE(${school.t.studentEnrollments.classId}, ${s.classId})`;
    const rows = await school.db
      .select({
        id: s.id,
        studentNo: s.studentNo,
        name: s.name,
        status: s.status,
        studentIndexId: s.studentIndexId,
        classId: effectiveClassId,
      })
      .from(s)
      .leftJoin(
        school.t.studentEnrollments,
        and(
          eq(school.t.studentEnrollments.studentId, s.id),
          eq(school.t.studentEnrollments.academicYearId, scope.academicYearId),
          isNull(school.t.studentEnrollments.deletedAt),
        ),
      )
      .where(
        and(
          studentScopeFilter(school, scope),
          eq(s.status, "studying"),
          classId ? eq(effectiveClassId, classId) : undefined,
        ),
      )
      .orderBy(asc(s.studentNo), asc(s.name), asc(s.id));
    if (!rows.length) return [];
    const indexes = await this.sources
      .get()
      .db.select({
        id: studentIndex.id,
        userId: studentIndex.userId,
      })
      .from(studentIndex)
      .where(
        and(
          inArray(
            studentIndex.id,
            rows.map((r) => r.studentIndexId),
          ),
          isNull(studentIndex.deletedAt),
        ),
      );
    const byId = new Map(indexes.map((r) => [r.id, r.userId]));
    return rows.map((r) => ({
      ...r,
      accountUserId: byId.get(r.studentIndexId) ?? null,
    }));
  }

  /** 全校未生成账号的在读学生总数（管理端提示用，不含明文）。 */
  async countPendingAccounts(school: SchoolDatabase, scope: SchoolRowScope) {
    const pending = await this.listAccountCandidates(school, scope);
    return pending.filter((r) => !r.accountUserId).length;
  }

  /** 插入学生账号（系统用户名）。冲突时返回 null，调用方按整批失败处理。 */
  async insertStudentAccount(
    tx: SchoolTransaction,
    input: typeof users.$inferInsert,
  ) {
    return (
      await tx.insert(users).values(input).onConflictDoNothing().returning()
    )[0];
  }

  /** 插入学生身份；已存在时返回空，调用方按幂等成功处理。 */
  async insertStudentIdentity(
    tx: SchoolTransaction,
    input: typeof identities.$inferInsert,
  ) {
    return (
      await tx
        .insert(identities)
        .values(input)
        .onConflictDoNothing()
        .returning()
    )[0];
  }

  /** 按内置角色编码查预置角色 ID（学生/家长默认角色分配）。 */
  async findPresetRoleId(tx: SchoolTransaction, code: string) {
    const [row] = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(
        and(
          eq(roles.code, code),
          eq(roles.kind, "preset"),
          isNull(roles.deletedAt),
        ),
      )
      .limit(1);
    return row?.id ?? null;
  }

  /** 给身份追加预置角色；已存在时幂等忽略。 */
  async assignPresetRole(
    tx: SchoolTransaction,
    identityId: string,
    roleId: string,
  ) {
    await tx
      .insert(identityRoles)
      .values({ identityId, roleId })
      .onConflictDoNothing();
  }

  /** 回填索引账号并递增版本。 */
  async backfillIndexUser(
    tx: SchoolTransaction,
    studentIndexId: string,
    userId: string,
    actorId: string,
  ) {
    return (
      await tx
        .update(studentIndex)
        .set({
          userId,
          version: sql`${studentIndex.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(
          and(
            eq(studentIndex.id, studentIndexId),
            isNull(studentIndex.deletedAt),
          ),
        )
        .returning()
    )[0];
  }

  /** 锁定账号行并重置初始密码（单人重置）：强制首次改密并递增 tokenVersion 使旧会话失效。 */
  async resetAccountPassword(
    tx: SchoolTransaction,
    userId: string,
    passwordHash: string,
    actorId: string,
  ) {
    return (
      await tx
        .update(users)
        .set({
          passwordHash,
          mustChangePassword: true,
          passwordChangedAt: null,
          failedAttempts: 0,
          lockedUntil: null,
          tokenVersion: sql`${users.tokenVersion} + 1`,
          version: sql`${users.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .returning()
    )[0];
  }

  /** 查找账号行（重置前确认用户名）。 */
  async findAccount(tx: SchoolTransaction, userId: string) {
    return (
      (
        await tx
          .select({ id: users.id, username: users.username })
          .from(users)
          .where(and(eq(users.id, userId), isNull(users.deletedAt)))
          .limit(1)
          .for("update")
      )[0] ?? null
    );
  }

  /** 同步登录映射一行（无历史时新建；已有由 syncStudentLogin 体系处理，这里只建档路径用）。 */
  async insertStudentLogin(
    tx: SchoolTransaction,
    input: typeof studentLogins.$inferInsert,
  ) {
    return (
      await tx
        .insert(studentLogins)
        .values(input)
        .onConflictDoNothing()
        .returning()
    )[0];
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
