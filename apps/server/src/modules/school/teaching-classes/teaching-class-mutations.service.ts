import { Inject, Injectable } from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type CreateTeachingClass,
  type DeleteTeachingClass,
  type SetTeachingClassStudents,
  setTeachingClassStudentsResultSchema,
  teachingClassMutationResultSchema,
  type UpdateTeachingClass,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { TeachingClassesRepository } from "./teaching-classes.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };

@Injectable()
export class TeachingClassMutationsService {
  constructor(
    @Inject(TeachingClassesRepository)
    private readonly repository: TeachingClassesRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}

  async authorize(
    action: "create" | "update" | "delete" | "restore",
    schoolId: string,
    calendar: ClassCalendarQuery,
    actor: IdentityContext,
    id?: string,
  ) {
    const permissionAction = action === "restore" ? "delete" : action;
    const scope = await this.scopes.resolve(
      actor.identityId,
      `school:teaching-class:${permissionAction}`,
      schoolId,
      calendar,
    );
    const school = await this.tenants.forSchool(scope.schoolId);
    if (id) {
      const deletedAfter =
        action === "restore" ? await this.deletedBoundary() : undefined;
      const target = await this.repository.findScoped(
        school,
        scope,
        id.toLowerCase(),
        deletedAfter,
      );
      if (!target) throw new ApiException(90004);
    }
  }

  /** 回收站保留期截止；恢复接口直调过期行按不存在处理。 */
  private async deletedBoundary() {
    return new Date(
      Date.now() - (await this.params.get("recycle.retention_days")) * 86400000,
    );
  }

  create(
    schoolId: string,
    calendar: ClassCalendarQuery,
    input: CreateTeachingClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.withTransaction(schoolId, async (tx, datasourceKey) => {
      await this.repository.lockFor(datasourceKey, tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teaching-class:create",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );
      const created = await this.repository.insert(tx, school, {
        id: v7(),
        academicYearId: scope.academicYearId,
        semesterId: scope.semesterId,
        name: input.name,
        sportItemCode: input.sportItemCode,
        status: input.status,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      });
      if (!created) throw new ApiException(90004);
      await this.auditWrite(tx, datasourceKey, school, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "teaching-class.create",
        targetType: "teaching_class",
        targetId: created.id,
        changes: {
          academicYearId: scope.academicYearId,
          semesterId: scope.semesterId,
          name: created.name,
          sportItemCode: created.sportItemCode,
          status: created.status,
        },
        ...metadata,
        createdAt: new Date(),
      });
      return teachingClassMutationResultSchema.parse({
        id: created.id,
        version: created.version,
      });
    });
  }

  update(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: UpdateTeachingClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const targetId = id.toLowerCase();
    return this.withTransaction(schoolId, async (tx, datasourceKey) => {
      await this.repository.lockFor(datasourceKey, tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teaching-class:update",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );
      const target = await this.repository.lockTarget(
        tx,
        school,
        scope,
        targetId,
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== input.version) throw new ApiException(90002);
      const updated = await this.repository.update(
        tx,
        school,
        targetId,
        input.version,
        actor.userId,
        {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.sportItemCode !== undefined
            ? { sportItemCode: input.sportItemCode }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      );
      if (!updated) throw new ApiException(90002);
      await this.auditWrite(tx, datasourceKey, school, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "teaching-class.update",
        targetType: "teaching_class",
        targetId: updated.id,
        changes: {
          before: {
            name: target.name,
            sportItemCode: target.sportItemCode,
            status: target.status,
          },
          after: {
            name: updated.name,
            sportItemCode: updated.sportItemCode,
            status: updated.status,
          },
        },
        ...metadata,
        createdAt: new Date(),
      });
      return teachingClassMutationResultSchema.parse({
        id: updated.id,
        version: updated.version,
      });
    });
  }

  delete(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: DeleteTeachingClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const targetId = id.toLowerCase();
    return this.withTransaction(schoolId, async (tx, datasourceKey) => {
      await this.repository.lockFor(datasourceKey, tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teaching-class:delete",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );
      const target = await this.repository.lockTarget(
        tx,
        school,
        scope,
        targetId,
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== input.version) throw new ApiException(90002);
      const studentCount = await this.repository.activeStudentCount(
        tx,
        school,
        targetId,
      );
      if (studentCount > 0) throw new ApiException(20102);
      const deleted = await this.repository.softDelete(
        tx,
        school,
        targetId,
        input.version,
        actor.userId,
      );
      if (!deleted) throw new ApiException(90002);
      await this.auditWrite(tx, datasourceKey, school, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "teaching-class.delete",
        targetType: "teaching_class",
        targetId: deleted.id,
        changes: { name: target.name },
        ...metadata,
        createdAt: new Date(),
      });
      return teachingClassMutationResultSchema.parse({
        id: deleted.id,
        version: deleted.version,
      });
    });
  }

  restore(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: DeleteTeachingClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const targetId = id.toLowerCase();
    return this.withTransaction(schoolId, async (tx, datasourceKey) => {
      await this.repository.lockFor(datasourceKey, tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teaching-class:delete",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );
      const deletedAfter = await this.deletedBoundary();
      const target = await this.repository.lockTarget(
        tx,
        school,
        scope,
        targetId,
        deletedAfter,
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== input.version) throw new ApiException(90002);
      const restored = await this.repository.restore(
        tx,
        school,
        scope,
        targetId,
        input.version,
        actor.userId,
        deletedAfter,
      );
      if (!restored) throw new ApiException(90002);
      await this.auditWrite(tx, datasourceKey, school, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "teaching-class.restore",
        targetType: "teaching_class",
        targetId: restored.id,
        changes: { name: target.name },
        ...metadata,
        createdAt: new Date(),
      });
      return teachingClassMutationResultSchema.parse({
        id: restored.id,
        version: restored.version,
      });
    });
  }

  setStudents(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: SetTeachingClassStudents,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const targetId = id.toLowerCase();
    const nextIds = input.studentIds.map((studentId) =>
      studentId.toLowerCase(),
    );
    return this.withTransaction(schoolId, async (tx, datasourceKey) => {
      await this.repository.lockFor(datasourceKey, tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teaching-class:update",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );
      const target = await this.repository.lockTarget(
        tx,
        school,
        scope,
        targetId,
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== input.version) throw new ApiException(90002);
      const validIds = await this.repository.studyingStudentIds(
        tx,
        school,
        nextIds,
      );
      if (validIds.size !== nextIds.length) throw new ApiException(20104);
      const existing = await this.repository.activeRoster(tx, school, targetId);
      const nextSet = new Set(nextIds);
      const existingSet = new Set(existing.map((row) => row.studentId));
      const toRemove = existing
        .filter((row) => !nextSet.has(row.studentId))
        .map((row) => row.id);
      const toAdd = nextIds
        .filter((studentId) => !existingSet.has(studentId))
        .map((studentId) => ({
          id: v7(),
          teachingClassId: targetId,
          studentId,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        }));
      await this.repository.removeStudents(tx, school, toRemove, actor.userId);
      await this.repository.addStudents(tx, school, toAdd);
      const updated = await this.repository.update(
        tx,
        school,
        targetId,
        input.version,
        actor.userId,
        {},
      );
      if (!updated) throw new ApiException(90002);
      await this.auditWrite(tx, datasourceKey, school, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "teaching-class.students.set",
        targetType: "teaching_class",
        targetId: updated.id,
        changes: {
          addedCount: toAdd.length,
          removedCount: toRemove.length,
          studentCount: nextIds.length,
        },
        ...metadata,
        createdAt: new Date(),
      });
      return setTeachingClassStudentsResultSchema.parse({
        id: updated.id,
        version: updated.version,
        addedCount: toAdd.length,
        removedCount: toRemove.length,
        studentCount: nextIds.length,
      });
    });
  }
  /** 按登记数据源开事务：默认同平台事务；独立数据源开本地事务并把审计写入本地 outbox。 */
  private withTransaction<T>(
    schoolId: string,
    run: (
      tx: Parameters<Parameters<typeof this.repository.transaction>[0]>[0],
      datasourceKey: string,
    ) => Promise<T>,
  ): Promise<T> {
    const nativeId = schoolId.toLowerCase();
    return (async () => {
      const school = await this.tenants.forSchool(nativeId);
      return this.repository.transactionFor(school.datasourceKey, (tx) =>
        run(tx, school.datasourceKey),
      );
    })();
  }

  private auditWrite(
    tx: Parameters<Parameters<typeof this.repository.transaction>[0]>[0],
    datasourceKey: string,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
    input: Parameters<typeof this.repository.audit>[1],
  ) {
    void school;
    if (datasourceKey === "default") return this.repository.audit(tx, input);
    return this.repository.auditRemote(tx, input);
  }
}
