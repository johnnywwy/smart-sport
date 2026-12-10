import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type TeachingClassListQuery,
  type TeachingClassStudentCandidateQuery,
  teachingClassCapabilitiesSchema,
  teachingClassListSchema,
  teachingClassSchema,
  teachingClassStudentCandidateListSchema,
  teachingClassStudentListSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { TeachingClassesRepository } from "./teaching-classes.repository.js";

@Injectable()
export class TeachingClassesService {
  constructor(
    @Inject(TeachingClassesRepository)
    private readonly repository: TeachingClassesRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}

  capabilities(
    schoolId: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
  ) {
    return this.withScope(
      schoolId,
      query,
      actor,
      "school:teaching-class:view",
      async (_school) => {
        let canCreate = false;
        try {
          await this.scopes.resolve(
            actor.identityId,
            "school:teaching-class:create",
            schoolId,
            query,
          );
          canCreate = true;
        } catch (error) {
          if (
            !(error instanceof ApiException) ||
            ![11101, 90004, 13001, 13002, 13003].includes(error.code)
          )
            throw error;
        }
        return teachingClassCapabilitiesSchema.parse({ canCreate });
      },
    );
  }

  list(
    schoolId: string,
    query: TeachingClassListQuery,
    actor: IdentityContext,
    id?: string,
  ) {
    return this.withScope(
      schoolId,
      query,
      actor,
      "school:teaching-class:view",
      async (school, scope) => {
        const deletedAfter = query.deleted
          ? new Date(
              Date.now() -
                (await this.params.get("recycle.retention_days")) * 86400000,
            )
          : undefined;
        const result = await this.repository.list(
          school,
          scope,
          query,
          id?.toLowerCase(),
          deletedAfter,
        );
        const ids = result.items.map((row) => row.id);
        const actions = new Map<string, Set<string>>();
        if (ids.length) {
          const actionNames: readonly ("update" | "delete")[] = query.deleted
            ? ["delete"]
            : ["update", "delete"];
          for (const action of actionNames) {
            try {
              const actionScope = await this.scopes.resolve(
                actor.identityId,
                `school:teaching-class:${action}`,
                schoolId,
                query,
              );
              actions.set(
                action,
                await this.repository.allowedIds(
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
        }
        return teachingClassListSchema.parse({
          ...result,
          page: query.page,
          pageSize: query.pageSize,
          items: result.items.map((row) => ({
            ...row,
            status: row.status as 0 | 1,
            allowedActions: (query.deleted
              ? actions.get("delete")?.has(row.id)
                ? ["restore"]
                : []
              : ["update", "delete"].filter((action) =>
                  actions.get(action)?.has(row.id),
                )) as ("update" | "delete" | "restore")[],
          })),
        });
      },
    );
  }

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
    return teachingClassSchema.parse(row);
  }

  students(
    schoolId: string,
    id: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
  ) {
    return this.withScope(
      schoolId,
      query,
      actor,
      "school:teaching-class:view",
      async (school, scope) => {
        const target = await this.repository.findScoped(
          school,
          scope,
          id.toLowerCase(),
        );
        if (!target) throw new ApiException(90004);
        const items = await this.repository.students(school, scope, target.id);
        return teachingClassStudentListSchema.parse({
          items,
          total: items.length,
        });
      },
    );
  }

  studentCandidates(
    schoolId: string,
    query: TeachingClassStudentCandidateQuery,
    actor: IdentityContext,
  ) {
    return this.withScope(
      schoolId,
      query,
      actor,
      "school:teaching-class:update",
      async (school, scope) => {
        const result = await this.repository.studentCandidates(
          school,
          scope,
          query,
        );
        return teachingClassStudentCandidateListSchema.parse({
          ...result,
          page: query.page,
          pageSize: query.pageSize,
        });
      },
    );
  }

  private async withScope<T>(
    schoolId: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
    permission: "school:teaching-class:view" | "school:teaching-class:update",
    run: (
      school: Awaited<ReturnType<TenantService["forSchool"]>>,
      scope: Awaited<ReturnType<SchoolDataScopeService["resolve"]>>,
    ) => Promise<T>,
  ): Promise<T> {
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
          permission,
          schoolId,
          query,
        );
        const school = await this.tenants.forSchool(scope.schoolId);
        const result = await run(school, scope);
        if (await this.contexts.isCurrent(revision)) return result;
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("教学班访问权限正在变更，请重试");
  }
}
