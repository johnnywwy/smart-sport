import { Inject, Injectable } from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type CreateStudent,
  type DeleteStudent,
  studentMutationResultSchema,
  type UpdateStudent,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { StudentIndexStatus } from "../../../schema/student-index.js";
import { OutboxService } from "../../foundation/outbox/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { syncStudentLoginInTransaction } from "../../platform/mobile/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { StudentsRepository } from "./students.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };

function mapStudentStatusToIndex(
  status: "studying" | "transferred_out" | "graduated" | "suspended",
): StudentIndexStatus {
  if (status === "graduated") return "graduated";
  if (status === "transferred_out") return "transferred_out";
  return "studying";
}

function isUniqueViolation(error: unknown, constraint: string) {
  const cause = (error as { cause?: unknown })?.cause ?? error;
  return (
    typeof cause === "object" &&
    cause !== null &&
    (cause as { code?: string }).code === "23505" &&
    (cause as { constraint?: string }).constraint === constraint
  );
}

@Injectable()
export class StudentMutationsService {
  constructor(
    @Inject(StudentsRepository) private readonly repository: StudentsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(MemberCredentials) private readonly credentials: MemberCredentials,
    @Inject(ParamsService) private readonly params: ParamsService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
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
      `school:student:${permissionAction}`,
      schoolId,
      calendar,
    );
    const school = await this.tenants.forSchool(scope.schoolId);
    if (!this.repository.isLocal(school)) throw new ApiException(13004);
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
    input: CreateStudent,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.repository
      .transaction(async (tx) => {
        await this.repository.lock(tx, schoolId);
        const scope = await this.scopes.resolve(
          actor.identityId,
          "school:student:create",
          schoolId,
          calendar,
        );
        const school = await this.tenants.forSchoolTransaction(
          tx,
          scope.schoolId,
        );
        const dictItem = await this.repository.findIdType(tx, input.idType);
        if (!dictItem) throw new ApiException(90001);
        if (!dictItem.enabled) throw new ApiException(30014);
        const targetClass = await this.repository.findScopedClass(
          tx,
          school,
          scope,
          input.classId.toLowerCase(),
        );
        if (!targetClass) throw new ApiException(90004);
        const duplicateNo = await this.repository.findByStudentNo(
          tx,
          school,
          input.studentNo,
        );
        if (duplicateNo) throw new ApiException(20103);

        const idHash = this.credentials.idCardHash(input.idType, input.idNo);
        const idCardEnc = this.credentials.encryptIdCard(input.idNo.trim());
        const existingIndex = await this.repository.lockIndexByHash(tx, idHash);
        const studentId = v7();
        const now = new Date();
        const historyEntry = {
          schoolId: scope.schoolId,
          studentId,
          status: "studying" as const,
          at: now.toISOString(),
        };

        let studentIndexId: string;
        if (existingIndex) {
          if (existingIndex.status === "studying") {
            const sameSchool =
              existingIndex.schoolId.toLowerCase() ===
              scope.schoolId.toLowerCase();
            throw new ApiException(sameSchool ? 20103 : 20201);
          }
          studentIndexId = existingIndex.id;
          await this.repository.updateIndex(
            tx,
            existingIndex.id,
            actor.userId,
            {
              schoolId: scope.schoolId,
              studentId,
              status: "studying",
              history: [...existingIndex.history, historyEntry],
            },
          );
        } else {
          studentIndexId = v7();
          await this.repository.insertIndex(tx, {
            id: studentIndexId,
            idHash,
            schoolId: scope.schoolId,
            studentId,
            status: "studying",
            history: [historyEntry],
            createdBy: actor.userId,
            updatedBy: actor.userId,
          });
        }

        const created = await this.repository.insertStudent(tx, school, {
          id: studentId,
          studentNo: input.studentNo,
          name: input.name,
          gender: input.gender,
          birthday: new Date(input.birthday),
          idType: input.idType,
          idCardEnc,
          idCardHash: idHash,
          classId: targetClass.id,
          status: "studying",
          studentIndexId,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        });
        if (!created) throw new ApiException(90500);
        await this.repository.insertEnrollment(tx, school, {
          id: v7(),
          studentId: created.id,
          academicYearId: scope.academicYearId,
          classId: targetClass.id,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        });
        // 复用已有索引（升学复学/转回）时学籍学校与学号可能变化：同事务同步登录映射并发事件。
        if (existingIndex) {
          await syncStudentLoginInTransaction(tx, {
            studentIndexId,
            schoolId: scope.schoolId,
            studentNo: created.studentNo,
            userId: existingIndex.userId,
            actorId: actor.userId,
          });
          await this.outbox.append(
            tx,
            {
              topic: "school.student.no_changed",
              schoolId: scope.schoolId,
              payload: { recordId: studentIndexId, version: created.version },
            },
            actor.userId,
          );
        }
        await this.repository.audit(tx, {
          orgId: scope.schoolId,
          schoolId: scope.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "student.create",
          targetType: "student",
          targetId: created.id,
          changes: {
            studentNo: created.studentNo,
            name: created.name,
            gender: created.gender,
            idType: created.idType,
            maskedIdNo: this.credentials.maskedIdCard(created.idCardEnc),
            classId: created.classId,
          },
          ...metadata,
          createdAt: now,
        });
        return studentMutationResultSchema.parse({
          id: created.id,
          version: created.version,
        });
      })
      .catch((error) => {
        if (isUniqueViolation(error, "students_student_no_active_unique"))
          throw new ApiException(20103);
        if (isUniqueViolation(error, "student_index_studying_hash_unique"))
          throw new ApiException(20103);
        throw error;
      });
  }

  update(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: UpdateStudent,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const targetId = id.toLowerCase();
    return this.repository
      .transaction(async (tx) => {
        await this.repository.lock(tx, schoolId);
        const scope = await this.scopes.resolve(
          actor.identityId,
          "school:student:update",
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

        if (
          input.studentNo !== undefined &&
          input.studentNo !== target.studentNo
        ) {
          const dup = await this.repository.findByStudentNo(
            tx,
            school,
            input.studentNo,
            target.id,
          );
          if (dup) throw new ApiException(20103);
        }

        let nextClassId: string | undefined;
        if (input.classId !== undefined) {
          const targetClass = await this.repository.findScopedClass(
            tx,
            school,
            scope,
            input.classId.toLowerCase(),
          );
          if (!targetClass) throw new ApiException(90004);
          nextClassId = targetClass.id;
        }

        let nextIdType: string | undefined;
        let nextIdCardEnc: string | undefined;
        let nextIdCardHash: string | undefined;
        if (input.idType !== undefined && input.idNo !== undefined) {
          const dictItem = await this.repository.findIdType(tx, input.idType);
          if (!dictItem) throw new ApiException(90001);
          if (!dictItem.enabled) throw new ApiException(30014);
          nextIdType = input.idType;
          nextIdCardEnc = this.credentials.encryptIdCard(input.idNo.trim());
          nextIdCardHash = this.credentials.idCardHash(
            input.idType,
            input.idNo,
          );
          if (nextIdCardHash !== target.idCardHash) {
            const conflict = await this.repository.lockIndexByHash(
              tx,
              nextIdCardHash,
            );
            if (
              conflict &&
              conflict.id !== target.studentIndexId &&
              conflict.status === "studying"
            ) {
              const sameSchool =
                conflict.schoolId.toLowerCase() ===
                scope.schoolId.toLowerCase();
              throw new ApiException(sameSchool ? 20103 : 20201);
            }
          }
        }

        const nextStatus = input.status ?? target.status;
        const nextIndexStatus = mapStudentStatusToIndex(nextStatus);
        const indexRow = await this.repository.lockIndexById(
          tx,
          target.studentIndexId,
        );
        const ownsIndex =
          indexRow?.schoolId.toLowerCase() === scope.schoolId.toLowerCase() &&
          indexRow?.studentId === target.id;
        if (
          !ownsIndex &&
          (nextIndexStatus !== mapStudentStatusToIndex(target.status) ||
            (nextIdCardHash !== undefined &&
              nextIdCardHash !== target.idCardHash))
        ) {
          if (nextIndexStatus === "studying" && indexRow?.status === "studying")
            throw new ApiException(20201);
          throw new ApiException(90004);
        }
        if (
          indexRow &&
          indexRow.schoolId.toLowerCase() === scope.schoolId.toLowerCase() &&
          indexRow.studentId === target.id
        ) {
          const hashChanged =
            nextIdCardHash !== undefined && nextIdCardHash !== indexRow.idHash;
          const statusChanged = nextIndexStatus !== indexRow.status;
          if (hashChanged || statusChanged) {
            if (statusChanged && nextIndexStatus === "studying") {
              const activeOther = await this.repository.lockIndexByHash(
                tx,
                nextIdCardHash ?? indexRow.idHash,
              );
              if (
                activeOther &&
                activeOther.id !== indexRow.id &&
                activeOther.status === "studying"
              ) {
                const sameSchool =
                  activeOther.schoolId.toLowerCase() ===
                  scope.schoolId.toLowerCase();
                throw new ApiException(sameSchool ? 20103 : 20201);
              }
            }
            await this.repository.updateIndex(tx, indexRow.id, actor.userId, {
              ...(hashChanged && nextIdCardHash !== undefined
                ? { idHash: nextIdCardHash }
                : {}),
              ...(statusChanged
                ? {
                    status: nextIndexStatus,
                    history: [
                      ...indexRow.history,
                      {
                        schoolId: scope.schoolId,
                        studentId: target.id,
                        status: nextIndexStatus,
                        at: new Date().toISOString(),
                      },
                    ],
                  }
                : {}),
            });
          }
        }

        const updated = await this.repository.updateStudent(
          tx,
          school,
          target.id,
          input.version,
          actor.userId,
          {
            ...(input.studentNo !== undefined
              ? { studentNo: input.studentNo }
              : {}),
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.gender !== undefined ? { gender: input.gender } : {}),
            ...(input.birthday !== undefined
              ? { birthday: new Date(input.birthday) }
              : {}),
            ...(nextIdType !== undefined ? { idType: nextIdType } : {}),
            ...(nextIdCardEnc !== undefined
              ? { idCardEnc: nextIdCardEnc }
              : {}),
            ...(nextIdCardHash !== undefined
              ? { idCardHash: nextIdCardHash }
              : {}),
            ...(nextClassId !== undefined ? { classId: nextClassId } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
          },
        );
        if (!updated) throw new ApiException(90002);

        if (nextClassId !== undefined) {
          await this.repository.upsertEnrollment(
            tx,
            school,
            target.id,
            scope.academicYearId,
            nextClassId,
            actor.userId,
            v7(),
          );
        }

        await this.repository.audit(tx, {
          orgId: scope.schoolId,
          schoolId: scope.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "student.update",
          targetType: "student",
          targetId: updated.id,
          changes: {
            before: {
              studentNo: target.studentNo,
              name: target.name,
              gender: target.gender,
              idType: target.idType,
              maskedIdNo: this.credentials.maskedIdCard(target.idCardEnc),
              classId: target.classId,
              status: target.status,
            },
            after: {
              studentNo: updated.studentNo,
              name: updated.name,
              gender: updated.gender,
              idType: updated.idType,
              maskedIdNo: this.credentials.maskedIdCard(updated.idCardEnc),
              classId: updated.classId,
              status: updated.status,
            },
          },
          ...metadata,
          createdAt: new Date(),
        });
        // 学号真正变化时：同事务更新登录映射，并追加引用事件供跨数据源消费者兜底。
        // indexRow 可能是事务内刚更新过的索引，userId 以它为准；无索引行时用旧值兜底。
        if (
          input.studentNo !== undefined &&
          input.studentNo !== target.studentNo
        ) {
          await syncStudentLoginInTransaction(tx, {
            studentIndexId: target.studentIndexId,
            schoolId: scope.schoolId,
            studentNo: updated.studentNo,
            userId: indexRow?.userId ?? null,
            actorId: actor.userId,
          });
          await this.outbox.append(
            tx,
            {
              topic: "school.student.no_changed",
              schoolId: scope.schoolId,
              payload: {
                recordId: target.studentIndexId,
                version: updated.version,
              },
            },
            actor.userId,
          );
        }
        return studentMutationResultSchema.parse({
          id: updated.id,
          version: updated.version,
        });
      })
      .catch((error) => {
        if (isUniqueViolation(error, "students_student_no_active_unique"))
          throw new ApiException(20103);
        if (isUniqueViolation(error, "student_index_studying_hash_unique"))
          throw new ApiException(20103);
        throw error;
      });
  }

  delete(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: DeleteStudent,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const targetId = id.toLowerCase();
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:student:delete",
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
      const deleted = await this.repository.softDeleteStudent(
        tx,
        school,
        target.id,
        input.version,
        actor.userId,
      );
      if (!deleted) throw new ApiException(90002);
      await this.repository.softDeleteIndex(
        tx,
        target.studentIndexId,
        scope.schoolId,
        target.id,
        actor.userId,
      );
      await this.repository.audit(tx, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "student.delete",
        targetType: "student",
        targetId: deleted.id,
        changes: {
          studentNo: target.studentNo,
          name: target.name,
          maskedIdNo: this.credentials.maskedIdCard(target.idCardEnc),
        },
        ...metadata,
        createdAt: new Date(),
      });
      return studentMutationResultSchema.parse({
        id: deleted.id,
        version: deleted.version,
      });
    });
  }

  restore(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: DeleteStudent,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const targetId = id.toLowerCase();
    return this.repository
      .transaction(async (tx) => {
        await this.repository.lock(tx, schoolId);
        const scope = await this.scopes.resolve(
          actor.identityId,
          "school:student:delete",
          schoolId,
          calendar,
        );
        const school = await this.tenants.forSchoolTransaction(
          tx,
          scope.schoolId,
        );
        if (!this.repository.isLocal(school)) throw new ApiException(13004);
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
        const restored = await this.repository.restoreStudent(
          tx,
          school,
          scope,
          targetId,
          input.version,
          actor.userId,
          deletedAfter,
        );
        if (!restored) throw new ApiException(90002);
        const indexRestored = await this.repository.restoreIndex(
          tx,
          target.studentIndexId,
          scope.schoolId,
          targetId,
          actor.userId,
        );
        if (!indexRestored) throw new ApiException(90002);
        await this.repository.audit(tx, {
          orgId: scope.schoolId,
          schoolId: scope.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "student.restore",
          targetType: "student",
          targetId: restored.id,
          changes: {
            studentNo: target.studentNo,
            name: target.name,
            maskedIdNo: this.credentials.maskedIdCard(target.idCardEnc),
          },
          ...metadata,
          createdAt: new Date(),
        });
        return studentMutationResultSchema.parse({
          id: restored.id,
          version: restored.version,
        });
      })
      .catch((error) => {
        if (isUniqueViolation(error, "students_student_no_active_unique"))
          throw new ApiException(20103);
        if (isUniqueViolation(error, "student_index_studying_hash_unique"))
          throw new ApiException(20103);
        throw error;
      });
  }
}
