import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  administrativeClassListSchema,
  type ClassCalendarQuery,
  type ClassWorkspaceListQuery,
} from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { ClassesRepository } from "./classes.repository.js";

@Injectable()
export class ClassesService {
  constructor(
    @Inject(ClassesRepository) private readonly repository: ClassesRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}
  async read(
    schoolId: string,
    id: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
  ) {
    const result = await this.list(
      schoolId,
      { ...query, page: 1, pageSize: 1 },
      actor,
      id,
    );
    const row = result.items[0];
    if (!row) throw new ApiException(90004);
    return row;
  }
  async list(
    schoolId: string,
    query: ClassWorkspaceListQuery,
    actor: IdentityContext,
    id?: string,
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context: fresh, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      if (
        fresh.userId !== actor.userId ||
        fresh.tokenVersion !== actor.tokenVersion
      )
        throw new ApiException(10005);
      try {
        const scope = await this.scopes.resolve(
          actor.identityId,
          "school:class:view",
          schoolId,
          query,
        );
        const school = await this.tenants.forSchool(scope.schoolId);
        const deletedAfter = query.deleted
          ? new Date(
              Date.now() -
                (await this.params.get("recycle.retention_days")) * 86400000,
            )
          : undefined;
        if (query.collegeId || query.majorId) {
          const selection = scope.selection;
          const whole =
            selection.grades === undefined &&
            selection.collegeIds === undefined &&
            selection.classIds === undefined;
          const candidates = await this.repository.structure(
            school,
            scope,
            "view",
            whole,
          );
          if (
            (query.collegeId &&
              !candidates.colleges.some(
                (c) => c.id === query.collegeId?.toLowerCase(),
              )) ||
            (query.majorId &&
              !candidates.majors.some(
                (m) =>
                  m.id === query.majorId?.toLowerCase() &&
                  (!query.collegeId ||
                    m.collegeId === query.collegeId.toLowerCase()),
              ))
          )
            throw new ApiException(90004);
        }
        const result = await this.repository.list(
          school,
          scope,
          query,
          id?.toLowerCase(),
          deletedAfter,
        );
        const ids = result.items.map((row) => row.id);
        const actions = new Map<string, Set<string>>();
        const actionNames: readonly ("update" | "delete")[] = query.deleted
          ? ["delete"]
          : ["update", "delete"];
        if (ids.length)
          for (const action of actionNames) {
            try {
              const actionScope = await this.scopes.resolve(
                actor.identityId,
                `school:class:${action}`,
                schoolId,
                query,
              );
              actions.set(
                action,
                await this.repository.allowed(
                  school,
                  actionScope,
                  ids,
                  deletedAfter,
                ),
              );
            } catch (error) {
              if (
                !(error instanceof ApiException) ||
                ![11101, 90004, 13001, 13002, 13003].includes(error.code)
              )
                throw error;
            }
          }
        const teachers = query.deleted
          ? []
          : await this.repository.teachers(school, scope, ids);
        const items = result.items.map((row) => {
          const years = scope.stageYears[String(row.stage)];
          if (!years) throw new ApiException(90004);
          const grade = calculateGrade({
            stage: row.stage as SchoolStage,
            years,
            enrollmentYear: row.entryYear,
            academicStartYear: scope.academicStartYear,
          });
          return {
            ...row,
            displayName: row.name || `${grade.name}(${row.classNo})班`,
            gradeCode: grade.code,
            gradeName: grade.name,
            gradeStatus: grade.status,
            teachers: teachers
              .filter((teacher) => teacher.classId === row.id)
              .map(({ classId: _, ...teacher }) => teacher),
            allowedActions: (query.deleted
              ? actions.get("delete")?.has(row.id)
                ? ["restore"]
                : []
              : ["update", "delete"].filter((action) =>
                  actions.get(action)?.has(row.id),
                )) as ("update" | "delete" | "restore")[],
          };
        });
        if (await this.contexts.isCurrent(revision))
          return administrativeClassListSchema.parse({
            ...result,
            items,
            page: query.page,
            pageSize: query.pageSize,
          });
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("班级访问权限正在变更，请重试");
  }
}
