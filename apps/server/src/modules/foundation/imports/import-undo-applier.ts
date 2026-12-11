import { Inject, Injectable } from "@nestjs/common";
import type { ImportSkippedRow } from "@smart-sport/contracts";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { TenantService } from "../../../infra/tenant/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { MembersRepository } from "../../platform/members/index.js";
import { ClassMutationsRepository } from "../../school/classes/index.js";
import { StudentsRepository } from "../../school/students/index.js";
import { TeachersRepository } from "../../school/teachers/index.js";
import { TeachingClassesRepository } from "../../school/teaching-classes/index.js";
import type {
  ImportBatchRow,
  ImportTransaction,
} from "./imports.repository.js";

/**
 * 导入撤销的实际删除逻辑：只软删除本批新增记录，已被引用或状态变化的条目跳过。
 * 请求线程与 worker 都不直接依赖它，只有撤销执行器在目标事务中调用。
 */
@Injectable()
export class ImportUndoApplier {
  constructor(
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(StudentsRepository) private readonly students: StudentsRepository,
    @Inject(ClassMutationsRepository)
    private readonly classes: ClassMutationsRepository,
    @Inject(TeachingClassesRepository)
    private readonly teachingClasses: TeachingClassesRepository,
    @Inject(TeachersRepository) private readonly teachers: TeachersRepository,
    @Inject(MembersRepository) private readonly members: MembersRepository,
  ) {}

  /** 在同一事务内撤销一条批次，返回实际撤销的记录数并填充跳过原因。 */
  async apply(
    tx: ImportTransaction,
    batch: ImportBatchRow,
    actor: IdentityContext,
    skipped: ImportSkippedRow[],
  ) {
    const schoolKey = batch.schoolId;
    if (!schoolKey) throw new Error("导入批次缺少学校");
    const school = await this.tenants.forSchoolTransaction(tx, schoolKey);
    const created = batch.createdIds ?? {};
    let undoneCount = 0;
    switch (batch.feature) {
      case "student":
        undoneCount += await this.undoStudents(
          tx,
          schoolKey,
          school,
          created.students ?? [],
          actor,
          skipped,
        );
        break;
      case "class":
        undoneCount += await this.undoClasses(
          tx,
          school,
          created.classes ?? [],
          actor,
          skipped,
        );
        break;
      case "teaching-class":
        undoneCount += await this.undoTeachingClasses(
          tx,
          school,
          created.teachingClasses ?? [],
          actor,
          skipped,
        );
        break;
      case "college":
        undoneCount += await this.undoColleges(
          tx,
          school,
          created.colleges ?? [],
          actor,
          skipped,
        );
        break;
      case "major":
        undoneCount += await this.undoMajors(
          tx,
          school,
          created.majors ?? [],
          actor,
          skipped,
        );
        break;
      case "score":
        undoneCount += await this.undoScores(
          tx,
          school,
          created.scoreRecords ?? [],
          actor,
          skipped,
        );
        break;
      case "teacher":
        undoneCount += await this.undoTeachers(
          tx,
          schoolKey,
          school,
          created,
          actor,
          skipped,
        );
        break;
    }
    return undoneCount;
  }

  private async undoStudents(
    tx: ImportTransaction,
    schoolId: string,
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    ids: string[],
    actor: IdentityContext,
    skipped: ImportSkippedRow[],
  ) {
    const wanted = unique(ids);
    if (wanted.length === 0) return 0;
    const s = school.t.students;
    const rows = await tx
      .select({ id: s.id, version: s.version, indexId: s.studentIndexId })
      .from(s)
      .where(and(inArray(s.id, wanted), isNull(s.deletedAt)))
      .for("update");
    const found = new Set(rows.map((row) => row.id));
    for (const id of wanted)
      if (!found.has(id)) skipped.push({ id, reason: "记录不存在或已删除" });
    let undone = 0;
    for (const row of rows) {
      const referenced = await tx
        .select({ id: school.t.teachingClassStudents.id })
        .from(school.t.teachingClassStudents)
        .where(
          and(
            eq(school.t.teachingClassStudents.studentId, row.id),
            isNull(school.t.teachingClassStudents.deletedAt),
          ),
        )
        .limit(1);
      if (referenced.length > 0) {
        skipped.push({ id: row.id, reason: "学生已被教学班引用" });
        continue;
      }
      const deleted = await this.students.softDeleteStudent(
        tx,
        school,
        row.id,
        row.version,
        actor.userId,
      );
      if (!deleted) {
        skipped.push({ id: row.id, reason: "学生状态已变化" });
        continue;
      }
      await this.students.softDeleteIndex(
        tx,
        row.indexId,
        schoolId,
        row.id,
        actor.userId,
      );
      undone += 1;
    }
    return undone;
  }

  private async undoClasses(
    tx: ImportTransaction,
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    ids: string[],
    actor: IdentityContext,
    skipped: ImportSkippedRow[],
  ) {
    const wanted = unique(ids);
    if (wanted.length === 0) return 0;
    const c = school.t.classes;
    const rows = await tx
      .select({ id: c.id })
      .from(c)
      .where(and(inArray(c.id, wanted), isNull(c.deletedAt)));
    const found = new Set(rows.map((row) => row.id));
    for (const id of wanted)
      if (!found.has(id)) skipped.push({ id, reason: "记录不存在或已删除" });
    let undone = 0;
    for (const row of rows) {
      if (await this.classes.studying(tx, school, row.id)) {
        skipped.push({ id: row.id, reason: "班级下仍有在读学生" });
        continue;
      }
      await tx
        .update(c)
        .set({
          deletedAt: new Date(),
          version: sql`${c.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actor.userId,
        })
        .where(and(eq(c.id, row.id), isNull(c.deletedAt)));
      undone += 1;
    }
    return undone;
  }

  private async undoTeachingClasses(
    tx: ImportTransaction,
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    ids: string[],
    actor: IdentityContext,
    skipped: ImportSkippedRow[],
  ) {
    const wanted = unique(ids);
    if (wanted.length === 0) return 0;
    const tc = school.t.teachingClasses;
    const rows = await tx
      .select({ id: tc.id })
      .from(tc)
      .where(and(inArray(tc.id, wanted), isNull(tc.deletedAt)));
    const found = new Set(rows.map((row) => row.id));
    for (const id of wanted)
      if (!found.has(id)) skipped.push({ id, reason: "记录不存在或已删除" });
    let undone = 0;
    for (const row of rows) {
      const students = await this.teachingClasses.activeStudentCount(
        tx,
        school,
        row.id,
      );
      if (students > 0) {
        skipped.push({ id: row.id, reason: "教学班下仍有选修学生" });
        continue;
      }
      await tx
        .update(tc)
        .set({
          deletedAt: new Date(),
          version: sql`${tc.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actor.userId,
        })
        .where(and(eq(tc.id, row.id), isNull(tc.deletedAt)));
      undone += 1;
    }
    return undone;
  }

  private async undoTeachers(
    tx: ImportTransaction,
    schoolId: string,
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    created: Record<string, string[]>,
    actor: IdentityContext,
    skipped: ImportSkippedRow[],
  ) {
    const wanted = unique(created.teacherProfiles ?? []);
    const identities = unique(created.teacherIdentities ?? []);
    let undone = 0;
    if (wanted.length > 0) {
      const p = school.t.teacherProfiles;
      const rows = await tx
        .select({ id: p.id, version: p.version, identityId: p.identityId })
        .from(p)
        .where(and(inArray(p.id, wanted), isNull(p.deletedAt)))
        .for("update");
      const found = new Set(rows.map((row) => row.id));
      for (const id of wanted)
        if (!found.has(id)) skipped.push({ id, reason: "记录不存在或已删除" });
      for (const row of rows) {
        const deleted = await this.teachers.softDeleteProfile(
          tx,
          school,
          row.id,
          row.version,
          actor.userId,
        );
        if (!deleted) {
          skipped.push({ id: row.id, reason: "教师状态已变化" });
          continue;
        }
        await this.members.softDelete(
          tx,
          row.identityId,
          schoolId,
          actor.userId,
        );
        await this.members.revokeSessions(tx, row.identityId);
        undone += 1;
      }
    }
    for (const identityId of identities) {
      const removed = await this.members.softDelete(
        tx,
        identityId,
        schoolId,
        actor.userId,
      );
      if (removed) await this.members.revokeSessions(tx, identityId);
    }
    return undone;
  }
  /** 撤销本批新增学院：仍有未删除专业时跳过，不强删引用数据。 */
  private async undoColleges(
    tx: ImportTransaction,
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    ids: string[],
    actor: IdentityContext,
    skipped: ImportSkippedRow[],
  ) {
    const wanted = unique(ids);
    if (wanted.length === 0) return 0;
    const c = school.t.colleges;
    const majors = school.t.majors;
    const rows = await tx
      .select({ id: c.id })
      .from(c)
      .where(and(inArray(c.id, wanted), isNull(c.deletedAt)))
      .for("update");
    const found = new Set(rows.map((row) => row.id));
    for (const id of wanted)
      if (!found.has(id)) skipped.push({ id, reason: "记录不存在或已删除" });
    let undone = 0;
    for (const row of rows) {
      const children = await tx
        .select({ id: majors.id })
        .from(majors)
        .where(and(eq(majors.collegeId, row.id), isNull(majors.deletedAt)))
        .limit(1);
      if (children.length > 0) {
        skipped.push({ id: row.id, reason: "学院下仍有专业" });
        continue;
      }
      await tx
        .update(c)
        .set({
          deletedAt: new Date(),
          version: sql`${c.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actor.userId,
        })
        .where(and(eq(c.id, row.id), isNull(c.deletedAt)));
      undone += 1;
    }
    return undone;
  }

  /** 撤销本批新增专业：仍有未删除行政班时跳过。 */
  private async undoMajors(
    tx: ImportTransaction,
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    ids: string[],
    actor: IdentityContext,
    skipped: ImportSkippedRow[],
  ) {
    const wanted = unique(ids);
    if (wanted.length === 0) return 0;
    const m = school.t.majors;
    const classes = school.t.classes;
    const rows = await tx
      .select({ id: m.id })
      .from(m)
      .where(and(inArray(m.id, wanted), isNull(m.deletedAt)))
      .for("update");
    const found = new Set(rows.map((row) => row.id));
    for (const id of wanted)
      if (!found.has(id)) skipped.push({ id, reason: "记录不存在或已删除" });
    let undone = 0;
    for (const row of rows) {
      const children = await tx
        .select({ id: classes.id })
        .from(classes)
        .where(and(eq(classes.majorId, row.id), isNull(classes.deletedAt)))
        .limit(1);
      if (children.length > 0) {
        skipped.push({ id: row.id, reason: "专业下仍有行政班" });
        continue;
      }
      await tx
        .update(m)
        .set({
          deletedAt: new Date(),
          version: sql`${m.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actor.userId,
        })
        .where(and(eq(m.id, row.id), isNull(m.deletedAt)));
      undone += 1;
    }
    return undone;
  }
  /** 撤销本批新增成绩：直接软删（成绩不被后续业务引用，已发布也随撤销回收）；已删记录跳过。 */
  private async undoScores(
    tx: ImportTransaction,
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    ids: string[],
    actor: IdentityContext,
    skipped: ImportSkippedRow[],
  ) {
    const wanted = unique(ids);
    if (wanted.length === 0) return 0;
    const r = school.t.scoreRecords;
    const rows = await tx
      .select({ id: r.id })
      .from(r)
      .where(and(inArray(r.id, wanted), isNull(r.deletedAt)))
      .for("update");
    const found = new Set(rows.map((row) => row.id));
    for (const id of wanted)
      if (!found.has(id)) skipped.push({ id, reason: "记录不存在或已删除" });
    let undone = 0;
    for (const row of rows) {
      await tx
        .update(r)
        .set({
          deletedAt: new Date(),
          version: sql`${r.version} + 1`,
          updatedAt: new Date(),
          updatedBy: actor.userId,
        })
        .where(and(eq(r.id, row.id), isNull(r.deletedAt)));
      undone += 1;
    }
    return undone;
  }
}

function unique(ids: string[]) {
  return [...new Set(ids.map((id) => id.toLowerCase()))];
}
