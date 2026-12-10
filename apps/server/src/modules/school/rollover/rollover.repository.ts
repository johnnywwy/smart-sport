import { Inject, Injectable } from "@nestjs/common";
import type { RolloverOptions, RolloverTotals } from "@smart-sport/contracts";
import {
  and,
  asc,
  count,
  desc,
  eq,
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
  academicYears,
  importBatches,
  organizations,
  promotionTransfers,
  schoolProfiles,
  schoolRollovers,
  semesters,
  transferRequests,
} from "../../../schema/public.js";

export type RolloverRow = typeof schoolRollovers.$inferSelect;
export type RolloverTransaction = SchoolTransaction;
export type AcademicYearRow = typeof academicYears.$inferSelect;

export type RolloverCreatedIds = {
  enrollments?: string[];
  classes?: string[];
  archivedClasses?: string[];
  assignments?: string[];
  graduatedStudents?: string[];
  suspendedStudents?: string[];
  archivedTeachingClasses?: string[];
  promotionTransfers?: string[];
};

export type RolloverExecutionResult = {
  summary: RolloverTotals;
  createdIds: RolloverCreatedIds;
};

/**
 * 学年切换的持久化：公共库保存切换记录与索引，学校库保存学籍、班级与任课。
 * 执行与撤回都在同一事务内完成，重跑按 id 幂等，不产生重复学籍。
 */
@Injectable()
export class RolloverRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  async school(schoolId: string) {
    const [row] = await this.sources
      .get()
      .db.select({
        id: organizations.id,
        name: organizations.name,
        type: organizations.type,
        status: organizations.status,
      })
      .from(organizations)
      .where(
        and(eq(organizations.id, schoolId), isNull(organizations.deletedAt)),
      );
    return row;
  }

  async currentYear() {
    const [row] = await this.sources
      .get()
      .db.select()
      .from(academicYears)
      .where(
        and(eq(academicYears.isCurrent, true), isNull(academicYears.deletedAt)),
      );
    return row;
  }

  async year(id: string) {
    const [row] = await this.sources
      .get()
      .db.select()
      .from(academicYears)
      .where(and(eq(academicYears.id, id), isNull(academicYears.deletedAt)));
    return row;
  }

  async semesters(academicYearId: string) {
    return this.sources
      .get()
      .db.select({ id: semesters.id, term: semesters.term })
      .from(semesters)
      .where(
        and(
          eq(semesters.academicYearId, academicYearId),
          isNull(semesters.deletedAt),
        ),
      );
  }

  /** 供页面在未显式传目标学年时取当前学年的下一学年草稿。 */
  async draftAfter(currentStartYear: number) {
    const [row] = await this.sources
      .get()
      .db.select()
      .from(academicYears)
      .where(
        and(
          eq(academicYears.status, "draft"),
          isNull(academicYears.deletedAt),
          sql`EXTRACT(YEAR FROM ${academicYears.startDate})::int > ${currentStartYear}`,
        ),
      )
      .orderBy(asc(academicYears.startDate), asc(academicYears.id));
    return row;
  }

  async profile(schoolId: string) {
    const [row] = await this.sources
      .get()
      .db.select()
      .from(schoolProfiles)
      .where(
        and(
          eq(schoolProfiles.schoolId, schoolId),
          isNull(schoolProfiles.deletedAt),
        ),
      );
    return row;
  }

  async byYear(schoolId: string, academicYearId: string) {
    const [row] = await this.sources
      .get()
      .db.select()
      .from(schoolRollovers)
      .where(
        and(
          eq(schoolRollovers.schoolId, schoolId),
          eq(schoolRollovers.academicYearId, academicYearId),
          ne(schoolRollovers.status, "undone"),
          isNull(schoolRollovers.deletedAt),
        ),
      );
    return row;
  }

  async latest(schoolId: string) {
    const [row] = await this.sources
      .get()
      .db.select()
      .from(schoolRollovers)
      .where(
        and(
          eq(schoolRollovers.schoolId, schoolId),
          isNull(schoolRollovers.deletedAt),
        ),
      )
      .orderBy(desc(schoolRollovers.createdAt), desc(schoolRollovers.id));
    return row;
  }

  async byId(id: string) {
    const [row] = await this.sources
      .get()
      .db.select()
      .from(schoolRollovers)
      .where(
        and(eq(schoolRollovers.id, id), isNull(schoolRollovers.deletedAt)),
      );
    return row;
  }

  async lockById(tx: RolloverTransaction, id: string) {
    const [row] = await tx
      .select()
      .from(schoolRollovers)
      .where(and(eq(schoolRollovers.id, id), isNull(schoolRollovers.deletedAt)))
      .for("update");
    return row;
  }

  async activeYears() {
    return this.sources
      .get()
      .db.select({ id: organizations.id })
      .from(organizations)
      .where(
        and(
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      );
  }

  /** 发起或重跑：同一 (学校, 学年) 只保留一行未撤销记录。 */
  async upsert(
    tx: RolloverTransaction,
    input: {
      id: string;
      schoolId: string;
      academicYearId: string;
      options: RolloverOptions;
      actorId: string;
    },
  ) {
    const existing = await tx
      .select({ id: schoolRollovers.id, version: schoolRollovers.version })
      .from(schoolRollovers)
      .where(
        and(
          eq(schoolRollovers.schoolId, input.schoolId),
          eq(schoolRollovers.academicYearId, input.academicYearId),
          ne(schoolRollovers.status, "undone"),
          isNull(schoolRollovers.deletedAt),
        ),
      )
      .for("update");
    const current = existing[0];
    if (current) {
      const [row] = await tx
        .update(schoolRollovers)
        .set({
          status: "pending",
          options: input.options,
          failureReason: null,
          taskId: null,
          updatedBy: input.actorId,
          updatedAt: new Date(),
          version: sql`${schoolRollovers.version} + 1`,
        })
        .where(eq(schoolRollovers.id, current.id))
        .returning();
      return row;
    }
    const [row] = await tx
      .insert(schoolRollovers)
      .values({
        id: input.id,
        schoolId: input.schoolId,
        academicYearId: input.academicYearId,
        status: "pending",
        options: input.options,
        createdBy: input.actorId,
        updatedBy: input.actorId,
      })
      .returning();
    return row;
  }

  async markRunning(tx: RolloverTransaction, id: string, taskId: string) {
    const [row] = await tx
      .update(schoolRollovers)
      .set({
        status: "running",
        taskId,
        failureReason: null,
        updatedAt: new Date(),
        version: sql`${schoolRollovers.version} + 1`,
      })
      .where(
        and(eq(schoolRollovers.id, id), ne(schoolRollovers.status, "undone")),
      )
      .returning();
    return row;
  }

  async markDone(
    tx: RolloverTransaction,
    input: {
      id: string;
      actorId: string;
      summary: RolloverTotals;
      createdIds: RolloverCreatedIds;
      undoDeadline: Date;
    },
  ) {
    const [row] = await tx
      .update(schoolRollovers)
      .set({
        status: "done",
        summary: input.summary,
        createdIds: input.createdIds,
        confirmedBy: input.actorId,
        confirmedAt: new Date(),
        undoDeadline: input.undoDeadline,
        failureReason: null,
        updatedAt: new Date(),
        version: sql`${schoolRollovers.version} + 1`,
      })
      .where(
        and(
          eq(schoolRollovers.id, input.id),
          eq(schoolRollovers.status, "running"),
        ),
      )
      .returning();
    if (!row) throw new Error("学年切换状态已变化");
    return row;
  }

  async markFailed(tx: RolloverTransaction, id: string, reason: string) {
    const [row] = await tx
      .update(schoolRollovers)
      .set({
        status: "failed",
        failureReason: reason.slice(0, 500),
        updatedAt: new Date(),
        version: sql`${schoolRollovers.version} + 1`,
      })
      .where(
        and(eq(schoolRollovers.id, id), eq(schoolRollovers.status, "running")),
      )
      .returning();
    return row;
  }

  async markUndoing(tx: RolloverTransaction, id: string, version: number) {
    const [row] = await tx
      .update(schoolRollovers)
      .set({
        status: "undoing",
        updatedAt: new Date(),
        version: sql`${schoolRollovers.version} + 1`,
      })
      .where(
        and(
          eq(schoolRollovers.id, id),
          eq(schoolRollovers.status, "done"),
          eq(schoolRollovers.version, version),
        ),
      )
      .returning();
    return row;
  }

  async markUndone(tx: RolloverTransaction, id: string, actorId: string) {
    const [row] = await tx
      .update(schoolRollovers)
      .set({
        status: "undone",
        undoneBy: actorId,
        undoneAt: new Date(),
        updatedAt: new Date(),
        version: sql`${schoolRollovers.version} + 1`,
      })
      .where(
        and(eq(schoolRollovers.id, id), eq(schoolRollovers.status, "undoing")),
      )
      .returning();
    if (!row) throw new Error("学年切换状态已变化");
    return row;
  }

  /** 撤回失败时把记录退回 done，让学校可以处理后重试。 */
  async revertUndo(id: string) {
    await this.sources
      .get()
      .db.update(schoolRollovers)
      .set({
        status: "done",
        updatedAt: new Date(),
        version: sql`${schoolRollovers.version} + 1`,
      })
      .where(
        and(eq(schoolRollovers.id, id), eq(schoolRollovers.status, "undoing")),
      );
  }

  async undoTimeline(schoolId: string, academicYearId: string) {
    const [row] = await this.sources
      .get()
      .db.select({
        confirmedAt: schoolRollovers.confirmedAt,
        undoneAt: schoolRollovers.undoneAt,
      })
      .from(schoolRollovers)
      .where(
        and(
          eq(schoolRollovers.schoolId, schoolId),
          eq(schoolRollovers.academicYearId, academicYearId),
        ),
      )
      .orderBy(desc(schoolRollovers.createdAt), desc(schoolRollovers.id))
      .limit(1);
    return row;
  }

  /** 新学年已有导入批次或已确认转学即不允许撤回，避免回退他人数据。 */
  async blockingImports(schoolId: string, academicYearId: string) {
    const [row] = await this.sources
      .get()
      .db.select({ value: count() })
      .from(importBatches)
      .where(
        and(
          eq(importBatches.schoolId, schoolId),
          eq(importBatches.academicYearId, academicYearId),
          ne(importBatches.status, "undone"),
          isNull(importBatches.deletedAt),
        ),
      );
    return row?.value ?? 0;
  }

  async blockingTransfers(schoolId: string, since: Date) {
    const [row] = await this.sources
      .get()
      .db.select({ value: count() })
      .from(transferRequests)
      .where(
        and(
          or(
            eq(transferRequests.fromSchoolId, schoolId),
            eq(transferRequests.toSchoolId, schoolId),
          ),
          eq(transferRequests.status, "approved"),
          isNull(transferRequests.deletedAt),
          sql`${transferRequests.decidedAt} IS NOT NULL AND ${transferRequests.decidedAt} >= ${since}`,
        ),
      );
    return row?.value ?? 0;
  }

  /** 本次升级生成的升学转入已有被目标校确认建档的，撤回升级必须拦截并列明。 */
  async blockingPromotions(rolloverId: string) {
    const [row] = await this.sources
      .get()
      .db.select({ value: count() })
      .from(promotionTransfers)
      .where(
        and(
          eq(promotionTransfers.rolloverId, rolloverId),
          eq(promotionTransfers.status, "approved"),
          isNull(promotionTransfers.deletedAt),
        ),
      );
    return row?.value ?? 0;
  }

  // ---- 学校库读取（预检查、预览、执行） ----

  async classesOf(school: SchoolDatabase, entryYears?: number[]) {
    const c = school.t.classes;
    return school.db
      .select({
        id: c.id,
        stage: c.stage,
        entryYear: c.entryYear,
        classNo: c.classNo,
        name: c.name,
        collegeId: c.collegeId,
        majorId: c.majorId,
        status: c.status,
      })
      .from(c)
      .where(
        and(
          isNull(c.deletedAt),
          entryYears?.length ? inArray(c.entryYear, entryYears) : undefined,
        ),
      )
      .orderBy(asc(c.stage), asc(c.entryYear), asc(c.classNo));
  }

  async studentsOf(school: SchoolDatabase) {
    const s = school.t.students;
    return school.db
      .select({
        id: s.id,
        name: s.name,
        classId: s.classId,
        status: s.status,
        indexId: s.studentIndexId,
        gender: s.gender,
        birthday: s.birthday,
        idType: s.idType,
        idCardEnc: s.idCardEnc,
        idCardHash: s.idCardHash,
      })
      .from(s)
      .where(isNull(s.deletedAt));
  }

  async enrollmentsOf(school: SchoolDatabase, academicYearId: string) {
    const e = school.t.studentEnrollments;
    return school.db
      .select({
        id: e.id,
        studentId: e.studentId,
        classId: e.classId,
      })
      .from(e)
      .where(and(eq(e.academicYearId, academicYearId), isNull(e.deletedAt)));
  }

  async assignmentsOf(school: SchoolDatabase, academicYearId: string) {
    const a = school.t.teacherAssignments;
    return school.db
      .select({
        id: a.id,
        teacherProfileId: a.teacherProfileId,
        classKind: a.classKind,
        classId: a.classId,
        semesterId: a.semesterId,
        subject: a.subject,
        isHead: a.isHead,
      })
      .from(a)
      .where(and(eq(a.academicYearId, academicYearId), isNull(a.deletedAt)));
  }

  async teachingClassesOf(school: SchoolDatabase, academicYearId: string) {
    const t = school.t.teachingClasses;
    return school.db
      .select({ id: t.id, status: t.status })
      .from(t)
      .where(and(eq(t.academicYearId, academicYearId), isNull(t.deletedAt)));
  }

  async pendingTransfersInvolving(schoolId: string) {
    const [row] = await this.sources
      .get()
      .db.select({ value: count() })
      .from(transferRequests)
      .where(
        and(
          or(
            eq(transferRequests.fromSchoolId, schoolId),
            eq(transferRequests.toSchoolId, schoolId),
          ),
          eq(transferRequests.status, "pending"),
          isNull(transferRequests.deletedAt),
        ),
      );
    return row?.value ?? 0;
  }

  async classHasTeacher(school: SchoolDatabase, classId: string, year: string) {
    const [row] = await school.db
      .select({ value: count() })
      .from(school.t.teacherAssignments)
      .where(
        and(
          eq(school.t.teacherAssignments.classId, classId),
          eq(school.t.teacherAssignments.academicYearId, year),
          isNull(school.t.teacherAssignments.deletedAt),
        ),
      );
    return (row?.value ?? 0) > 0;
  }
}
