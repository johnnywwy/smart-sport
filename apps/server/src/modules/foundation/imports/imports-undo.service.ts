import { Inject, Injectable } from "@nestjs/common";
import {
  type ImportSkippedRow,
  type ImportUndo,
  type ImportUndoResult,
  importUndoResultSchema,
} from "@smart-sport/contracts";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { MembersRepository } from "../../platform/members/index.js";
import { ClassMutationsRepository } from "../../school/classes/index.js";
import { StudentsRepository } from "../../school/students/index.js";
import { TeachersRepository } from "../../school/teachers/index.js";
import { TeachingClassesRepository } from "../../school/teaching-classes/index.js";
import { FileAccessService } from "../files/index.js";
import { importPermissionFor } from "./import-features.js";
import {
  ImportsRepository,
  type ImportTransaction,
} from "./imports.repository.js";

@Injectable()
export class ImportsUndoService {
  constructor(
    @Inject(FileAccessService) private readonly access: FileAccessService,
    @Inject(ImportsRepository) private readonly batches: ImportsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(StudentsRepository) private readonly students: StudentsRepository,
    @Inject(ClassMutationsRepository)
    private readonly classes: ClassMutationsRepository,
    @Inject(TeachingClassesRepository)
    private readonly teachingClasses: TeachingClassesRepository,
    @Inject(TeachersRepository) private readonly teachers: TeachersRepository,
    @Inject(MembersRepository) private readonly members: MembersRepository,
  ) {}

  async undo(
    actor: IdentityContext,
    schoolId: string,
    batchId: string,
    input: ImportUndo,
  ): Promise<ImportUndoResult> {
    const schoolKey = schoolId.toLowerCase();
    const id = batchId.toLowerCase();
    const { context } = await this.access.snapshot(actor, schoolKey);
    const batch = await this.batches.owned(
      id,
      context.identityId,
      context.orgId,
    );
    if (!batch || batch.schoolId !== schoolKey) throw new ApiException(90004);
    if (!actor.permissions.has(importPermissionFor[batch.feature]))
      throw new ApiException(11101);
    assertUndoable(batch.status, batch.expiresAt, batch.version, input.version);

    return this.batches.transaction(async (tx) => {
      const locked = await this.batches.lockOwned(
        tx,
        id,
        context.identityId,
        context.orgId,
      );
      if (!locked || locked.schoolId !== schoolKey)
        throw new ApiException(90004);
      assertUndoable(
        locked.status,
        locked.expiresAt,
        locked.version,
        input.version,
      );
      const school = await this.tenants.forSchoolTransaction(tx, schoolKey);
      const created = locked.createdIds ?? {};
      const skipped: ImportSkippedRow[] = [];
      let undoneCount = 0;
      switch (locked.feature) {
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
      const finished = await this.batches.finishUndo(
        tx,
        id,
        context.identityId,
        input.version,
      );
      if (!finished) throw new ApiException(20302);
      await this.batches.audit(tx, {
        id: v7(),
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: context.orgId,
        schoolId: schoolKey,
        action: "import.undo",
        targetType: "import_batch",
        targetId: id,
        changes: {
          feature: locked.feature,
          undoneCount,
          skipped: skipped.map((row) => row.id),
        },
        ip: "import",
        userAgent: "import",
        traceId: v7(),
        createdAt: new Date(),
      });
      return importUndoResultSchema.parse({
        id,
        version: finished.version,
        undoneCount,
        skippedCount: skipped.length,
        skipped,
      });
    });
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
}

function lc(id: string) {
  return id.toLowerCase();
}

function unique(ids: string[]) {
  return [...new Set(ids.map(lc))];
}

function assertUndoable(
  status: string,
  expiresAt: Date,
  version: number,
  inputVersion: number,
) {
  if (status === "undone" || status === "undoing")
    throw new ApiException(20302);
  if (status !== "done") throw new ApiException(20302);
  if (expiresAt.getTime() < Date.now()) throw new ApiException(20301);
  if (version !== inputVersion) throw new ApiException(90002);
}
