import { Inject, Injectable } from "@nestjs/common";
import {
  type BatchSetAssignments,
  batchSetAssignmentsResultSchema,
  type ClassCalendarQuery,
  type CopyAssignmentsFromLastYear,
  copyAssignmentsResultSchema,
} from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { AssignmentsRepository } from "./assignments.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };

@Injectable()
export class AssignmentMutationsService {
  constructor(
    @Inject(AssignmentsRepository)
    private readonly assignments: AssignmentsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
  ) {}

  async authorize(
    schoolId: string,
    calendar: ClassCalendarQuery,
    actor: IdentityContext,
  ) {
    const scope = await this.scopes.resolve(
      actor.identityId,
      "school:teacher:update",
      schoolId,
      calendar,
    );
    const school = await this.tenants.forSchool(scope.schoolId);
    if (!this.assignments.isLocal(school)) throw new ApiException(13004);
  }

  async batchSet(
    schoolId: string,
    calendar: ClassCalendarQuery,
    input: BatchSetAssignments,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const teacherId = input.teacherId.toLowerCase();
    const normalizedItems = input.items.map((item) => ({
      classKind: item.classKind,
      classId: item.classId.toLowerCase(),
      subject: item.subject.trim(),
      isHead: item.classKind === "admin" ? item.isHead : false,
    }));
    return this.assignments.transaction(async (tx) => {
      await this.assignments.lock(tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teacher:update",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );

      const teacher = await this.assignments.findActiveTeacher(
        tx,
        school,
        teacherId,
      );
      if (!teacher) throw new ApiException(90004);

      const adminIds = [
        ...new Set(
          normalizedItems
            .filter((item) => item.classKind === "admin")
            .map((item) => item.classId),
        ),
      ];
      const teachingIds = [
        ...new Set(
          normalizedItems
            .filter((item) => item.classKind === "teaching")
            .map((item) => item.classId),
        ),
      ];

      const allowedAdmins = await this.assignments.scopedAdminClasses(
        tx,
        school,
        scope,
        adminIds,
      );
      if (allowedAdmins.size !== adminIds.length) throw new ApiException(90004);

      const allowedTeachings = await this.assignments.scopedTeachingClasses(
        tx,
        school,
        scope,
        teachingIds,
      );
      if (allowedTeachings.size !== teachingIds.length)
        throw new ApiException(90004);

      const existing = await this.assignments.scopedTeacherAssignments(
        tx,
        school,
        scope,
        teacherId,
      );
      const keyOf = (item: {
        classKind: string;
        classId: string;
        subject: string;
      }) => `${item.classKind}:${item.classId}:${item.subject.toLowerCase()}`;

      const existingMap = new Map(existing.map((row) => [keyOf(row), row]));
      const nextKeys = new Set(normalizedItems.map(keyOf));
      const toDelete = existing
        .filter((row) => !nextKeys.has(keyOf(row)))
        .map((row) => row.id);
      const toUpdate: Array<{ id: string; isHead: boolean }> = [];
      const toCreate: Array<typeof school.t.teacherAssignments.$inferInsert> =
        [];
      const headAdminIds: string[] = [];

      for (const item of normalizedItems) {
        if (item.classKind === "admin" && item.isHead)
          headAdminIds.push(item.classId);
        const current = existingMap.get(keyOf(item));
        if (!current) {
          toCreate.push({
            id: v7(),
            teacherProfileId: teacherId,
            classKind: item.classKind,
            classId: item.classId,
            academicYearId: scope.academicYearId,
            semesterId: item.classKind === "teaching" ? scope.semesterId : null,
            subject: item.subject,
            isHead: item.isHead,
            createdBy: actor.userId,
            updatedBy: actor.userId,
          });
        } else if (current.isHead !== item.isHead) {
          toUpdate.push({ id: current.id, isHead: item.isHead });
        }
      }

      await this.assignments.clearOtherHeads(
        tx,
        school,
        scope.academicYearId,
        headAdminIds,
        teacherId,
        actor.userId,
      );
      await this.assignments.softDeleteAssignments(
        tx,
        school,
        toDelete,
        actor.userId,
      );
      for (const row of toUpdate) {
        await this.assignments.updateAssignmentHead(
          tx,
          school,
          row.id,
          row.isHead,
          actor.userId,
        );
      }
      await this.assignments.insertAssignments(tx, school, toCreate);

      await this.assignments.audit(tx, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "teacher.assignments.batch-set",
        targetType: "teacher_profile",
        targetId: teacherId,
        changes: {
          academicYearId: scope.academicYearId,
          semesterId: scope.semesterId,
          createdCount: toCreate.length,
          updatedCount: toUpdate.length,
          deletedCount: toDelete.length,
        },
        ...metadata,
        createdAt: new Date(),
      });

      return batchSetAssignmentsResultSchema.parse({
        teacherId,
        createdCount: toCreate.length,
        updatedCount: toUpdate.length,
        deletedCount: toDelete.length,
      });
    });
  }

  async copyFromLastYear(
    schoolId: string,
    calendar: ClassCalendarQuery,
    input: CopyAssignmentsFromLastYear,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.assignments.transaction(async (tx) => {
      await this.assignments.lock(tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teacher:update",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );

      const previous = await this.assignments.previousAcademicYear(
        tx,
        scope.academicStartYear,
      );
      if (!previous) throw new ApiException(90004);

      const sourceRows = (
        await this.assignments.sourceYearAdminAssignments(
          tx,
          school,
          scope,
          previous.id,
        )
      ).filter((row) => {
        const years = scope.stageYears[String(row.stage)];
        if (!years) return false;
        return (
          calculateGrade({
            stage: row.stage as SchoolStage,
            years,
            enrollmentYear: row.entryYear,
            academicStartYear: scope.academicStartYear,
          }).status !== "graduated"
        );
      });

      const existingTargetRows =
        await this.assignments.targetYearAdminAssignments(
          tx,
          school,
          scope,
          scope.academicYearId,
        );

      if (input.mode === "replace" && existingTargetRows.length) {
        await this.assignments.softDeleteAssignments(
          tx,
          school,
          existingTargetRows.map((row) => row.id),
          actor.userId,
        );
      }

      const activeTargetRows =
        input.mode === "replace" ? [] : existingTargetRows;
      const existingKeys = new Set(
        activeTargetRows.map(
          (row) =>
            `${row.teacherProfileId}:${row.classId}:${row.subject.toLowerCase()}`,
        ),
      );
      const headClassIds = new Set(
        activeTargetRows.filter((row) => row.isHead).map((row) => row.classId),
      );

      const toInsert: Array<typeof school.t.teacherAssignments.$inferInsert> =
        [];
      let skippedCount = 0;

      for (const row of sourceRows) {
        const key = `${row.teacherProfileId}:${row.classId}:${row.subject.toLowerCase()}`;
        if (existingKeys.has(key)) {
          skippedCount++;
          continue;
        }
        existingKeys.add(key);
        const isHead = row.isHead && !headClassIds.has(row.classId);
        if (isHead) headClassIds.add(row.classId);
        toInsert.push({
          id: v7(),
          teacherProfileId: row.teacherProfileId,
          classKind: "admin",
          classId: row.classId,
          academicYearId: scope.academicYearId,
          semesterId: null,
          subject: row.subject,
          isHead,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        });
      }

      await this.assignments.insertAssignments(tx, school, toInsert);
      await this.assignments.audit(tx, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "teacher.assignments.copy-from-last-year",
        targetType: "academic_year",
        targetId: scope.academicYearId,
        changes: {
          sourceAcademicYearId: previous.id,
          targetAcademicYearId: scope.academicYearId,
          mode: input.mode,
          copiedCount: toInsert.length,
          skippedCount,
        },
        ...metadata,
        createdAt: new Date(),
      });

      return copyAssignmentsResultSchema.parse({
        sourceAcademicYearId: previous.id,
        targetAcademicYearId: scope.academicYearId,
        copiedCount: toInsert.length,
        skippedCount,
      });
    });
  }
}
