import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type ClassOptionsQuery,
  classOptionsSchema,
} from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import {
  type SchoolDatabase,
  TenantService,
} from "../../../infra/tenant/index.js";
import type { SchoolRowScope } from "../../../infra/tenant/scope-filter.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { ClassMutationsService } from "./class-mutations.service.js";
import { ClassesRepository } from "./classes.repository.js";

@Injectable()
export class ClassOptionsService {
  constructor(
    @Inject(ClassesRepository) private readonly repository: ClassesRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ClassMutationsService)
    private readonly mutations: ClassMutationsService,
  ) {}
  async options(
    schoolId: string,
    query: ClassOptionsQuery,
    actor: IdentityContext,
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
          `school:class:${query.action}`,
          schoolId,
          query,
        );
        const school = await this.tenants.forSchool(scope.schoolId);
        const grades = await this.grades(school, scope, query.action);
        let canCreate = query.action === "create" && grades.length > 0;
        if (query.action === "view") {
          try {
            const creation = await this.scopes.resolve(
              actor.identityId,
              "school:class:create",
              schoolId,
              query,
            );
            canCreate =
              (await this.grades(school, creation, "create")).length > 0;
          } catch (error) {
            if (
              !(error instanceof ApiException) ||
              ![11101, 90004, 13001, 13002, 13003].includes(error.code)
            )
              throw error;
          }
        }
        if (await this.contexts.isCurrent(revision))
          return classOptionsSchema.parse({ grades, canCreate });
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("班级候选权限正在变更，请重试");
  }
  private async grades(
    school: SchoolDatabase,
    scope: SchoolRowScope,
    action: "view" | "create",
  ) {
    if (action === "create" && !this.mutations.supports(school)) return [];
    const selection = scope.selection;
    const whole =
      selection.grades === undefined &&
      selection.collegeIds === undefined &&
      selection.classIds === undefined;
    // 任教班级或学院只补充查看候选，不能借此获得新增整个年级的权限。
    const rows =
      action === "view" && !whole
        ? await this.repository.gradeCandidates(school, scope)
        : [];
    return Object.entries(scope.stageYears).flatMap(([key, years]) => {
      const stage = Number(key) as SchoolStage;
      if (!years || (action === "create" && stage === 4)) return [];
      return Array.from({ length: years }, (_, index) => {
        const entryYear = scope.academicStartYear - index;
        if (entryYear < 1 || entryYear > 9998) return [];
        const grade = calculateGrade({
          stage,
          years,
          enrollmentYear: entryYear,
          academicStartYear: scope.academicStartYear,
        });
        if (
          grade.code === null ||
          (!whole &&
            !selection.grades?.includes(grade.code) &&
            !rows.some(
              (row) => row.stage === stage && row.entryYear === entryYear,
            ))
        )
          return [];
        return [{ code: grade.code, name: grade.name, stage, entryYear }];
      }).flat();
    });
  }
}
