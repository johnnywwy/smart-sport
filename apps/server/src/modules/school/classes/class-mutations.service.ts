import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type CreateClass,
  classMutationResultSchema,
  createClassSchema,
  type DeleteClass,
  type UpdateClass,
} from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import { v7 } from "uuid";
import { ApiException, invalidRequest } from "../../../api-response.js";
import {
  type SchoolDatabase,
  TenantService,
} from "../../../infra/tenant/index.js";
import type { SchoolRowScope } from "../../../infra/tenant/scope-filter.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import {
  ClassMutationsRepository,
  type ClassTransaction,
} from "./class-mutations.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };
@Injectable()
export class ClassMutationsService {
  constructor(
    @Inject(ClassMutationsRepository)
    private readonly repository: ClassMutationsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}
  supports(_school: SchoolDatabase) {
    return true;
  }
  create(
    schoolId: string,
    calendar: ClassCalendarQuery,
    input: CreateClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.write(
      "create",
      schoolId,
      null,
      calendar,
      input,
      actor,
      metadata,
    );
  }
  update(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: UpdateClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.write("update", schoolId, id, calendar, input, actor, metadata);
  }
  delete(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: DeleteClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.write("delete", schoolId, id, calendar, input, actor, metadata);
  }
  restore(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: DeleteClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.write(
      "restore",
      schoolId,
      id,
      calendar,
      input,
      actor,
      metadata,
    );
  }
  /** 幂等重放前只校验权限边界；版本与业务前置条件留在真正写事务中。 */
  async authorize(
    action: "create" | "update" | "delete" | "restore",
    schoolId: string,
    id: string | null,
    calendar: ClassCalendarQuery,
    input: CreateClass | UpdateClass | DeleteClass,
    actor: IdentityContext,
  ) {
    schoolId = schoolId.toLowerCase();
    const school0 = await this.tenants.forSchool(schoolId);
    return this.repository.transactionFor(school0.datasourceKey, async (tx) => {
      await this.boundaryFor(school0.datasourceKey, tx, schoolId);
      const { context: fresh, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      if (
        fresh.userId !== actor.userId ||
        fresh.tokenVersion !== actor.tokenVersion
      )
        throw new ApiException(10005);
      const deletedAfter =
        action === "restore" ? await this.deletedBoundary() : undefined;
      const scope = await this.scopes.resolve(
        actor.identityId,
        `school:class:${action === "restore" ? "delete" : action}`,
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchool(schoolId);
      if (
        id &&
        !(await this.repository.visible(
          tx,
          school,
          scope,
          id.toLowerCase(),
          deletedAfter,
        ))
      )
        throw new ApiException(90004);
      if (action !== "delete" && action !== "restore") {
        const data = input as CreateClass;
        if (!scope.stageYears[String(data.stage)])
          throw invalidRequest([{ path: ["stage"] }]);
        if (!this.allows(scope, data, id?.toLowerCase()))
          throw new ApiException(90004);
      }
      if (!(await this.contexts.isCurrent(revision)))
        throw new ServiceUnavailableException("班级权限正在变更，请重试");
    });
  }
  /** 回收站保留期截止；恢复接口直调过期行按不存在处理。 */
  private async deletedBoundary() {
    return new Date(
      Date.now() - (await this.params.get("recycle.retention_days")) * 86400000,
    );
  }
  private async write(
    action: "create" | "update" | "delete" | "restore",
    schoolId: string,
    id: string | null,
    calendar: ClassCalendarQuery,
    input: CreateClass | UpdateClass | DeleteClass,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    schoolId = schoolId.toLowerCase();
    try {
      const school0 = await this.tenants
        .forSchool(schoolId)
        .catch(() => undefined);
      const dsKey = school0?.datasourceKey ?? "default";
      return await this.repository.transactionFor(dsKey, async (tx) => {
        await this.boundaryFor(dsKey, tx, schoolId);
        const { context: fresh, revision } = await this.contexts.loadSnapshot(
          actor.identityId,
          actor.client,
        );
        if (
          fresh.userId !== actor.userId ||
          fresh.tokenVersion !== actor.tokenVersion
        )
          throw new ApiException(10005);
        let scope = await this.scopes.resolve(
          actor.identityId,
          `school:class:${action === "restore" ? "delete" : action}`,
          schoolId,
          calendar,
        );
        const school = await this.tenants.forSchool(schoolId);
        const targetId = id?.toLowerCase() ?? v7();
        const deletedAfter =
          action === "restore" ? await this.deletedBoundary() : undefined;
        const before =
          action === "create"
            ? undefined
            : await this.repository.target(
                tx,
                school,
                scope,
                targetId,
                deletedAfter,
              );
        if (action !== "create") {
          if (!before) throw new ApiException(90004);
          // 目标行锁后重算任课范围；任课/学生写入也须先锁定有效班级行。
          scope = await this.scopes.resolve(
            actor.identityId,
            `school:class:${action === "restore" ? "delete" : action}`,
            schoolId,
            calendar,
          );
          if (
            !(await this.repository.visible(
              tx,
              school,
              scope,
              targetId,
              deletedAfter,
            ))
          )
            throw new ApiException(90004);
          if (!("version" in input) || before.version !== input.version)
            throw new ApiException(90002);
        }
        let data: CreateClass | undefined;
        if (action !== "delete" && action !== "restore") {
          const { version: _, ...fields } = input as UpdateClass;
          const parsed = createClassSchema.safeParse(fields);
          if (!parsed.success) throw invalidRequest(parsed.error.issues);
          data = parsed.data;
          if (!scope.stageYears[String(data.stage)])
            throw invalidRequest([{ path: ["stage"] }]);
          if (
            !this.allows(
              scope,
              data,
              action === "create" ? undefined : targetId,
            )
          )
            throw new ApiException(90004);
          if (
            data.collegeId &&
            data.majorId &&
            !(await this.repository.associations(
              tx,
              school,
              data.collegeId,
              data.majorId,
            ))
          )
            throw new ApiException(90004);
        }
        if (
          action === "restore" &&
          before?.collegeId &&
          before?.majorId &&
          !(await this.repository.parentsAlive(
            tx,
            school,
            before.collegeId,
            before.majorId,
          ))
        )
          throw new ApiException(90004);
        if (
          action === "delete" &&
          (await this.repository.studying(tx, school, targetId))
        )
          throw new ApiException(20102);
        const row =
          action === "create" && data
            ? await this.repository.create(
                tx,
                school,
                targetId,
                data,
                actor.identityId,
              )
            : action === "restore"
              ? await this.repository.restore(
                  tx,
                  school,
                  scope,
                  targetId,
                  (input as DeleteClass).version,
                  actor.identityId,
                  deletedAfter as Date,
                )
              : await this.repository.update(
                  tx,
                  school,
                  scope,
                  targetId,
                  (input as DeleteClass).version,
                  action === "delete"
                    ? { deletedAt: new Date() }
                    : (data ?? {}),
                  actor.identityId,
                );
        if (!row) throw new ApiException(90002);
        if (
          action !== "delete" &&
          action !== "restore" &&
          !(await this.repository.visible(tx, school, scope, targetId))
        )
          throw new ApiException(90004);
        if (!(await this.contexts.isCurrent(revision)))
          throw new ServiceUnavailableException("班级写入权限正在变更，请重试");
        const fields = [
          "stage",
          "entryYear",
          "classNo",
          "name",
          "collegeId",
          "majorId",
          "status",
          "deletedAt",
        ] as const;
        await this.repository.auditWrite(tx, dsKey, {
          userId: actor.userId,
          identityId: actor.identityId,
          orgId: fresh.orgId,
          schoolId,
          action: `school.class.${action}`,
          targetType: "class",
          targetId,
          changes: Object.fromEntries(
            fields
              .filter(
                (field) =>
                  JSON.stringify(before?.[field] ?? null) !==
                  JSON.stringify(row[field]),
              )
              .map((field) => [field, [before?.[field] ?? null, row[field]]]),
          ),
          ...metadata,
          createdAt: new Date(),
        });
        return classMutationResultSchema.parse({
          id: row.id,
          version: row.version,
        });
      });
    } catch (error) {
      const cause = (error as { cause?: unknown }).cause ?? error;
      if (
        (cause as { code?: string }).code === "23505" &&
        [
          "classes_grade_no_active_unique",
          "classes_grade_no_without_major_active_unique",
        ].includes((cause as { constraint?: string }).constraint ?? "")
      )
        throw new ApiException(20101);
      throw error;
    }
  }
  private async boundaryFor(
    datasourceKey: string,
    tx: ClassTransaction,
    schoolId: string,
  ) {
    const row = await this.repository.lockFor(datasourceKey, tx, schoolId);
    if (datasourceKey === "default" && row?.status !== "active")
      throw new ApiException(90004);
  }
  /** 新增和编辑后的字段也必须落在该动作范围，避免把班级移到范围外。 */
  private allows(scope: SchoolRowScope, input: CreateClass, id?: string) {
    const selection = scope.selection;
    if (
      selection.grades === undefined &&
      selection.collegeIds === undefined &&
      selection.classIds === undefined
    )
      return true;
    if (id && selection.classIds?.includes(id)) return true;
    if (input.collegeId && selection.collegeIds?.includes(input.collegeId))
      return true;
    const years = scope.stageYears[String(input.stage)];
    if (!years) return false;
    const grade = calculateGrade({
      stage: input.stage as SchoolStage,
      years,
      enrollmentYear: input.entryYear,
      academicStartYear: scope.academicStartYear,
    });
    return grade.code !== null && !!selection.grades?.includes(grade.code);
  }
}
