import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type CollegeCapabilitiesQuery,
  collegeCapabilitiesSchema,
  collegeListSchema,
  type MajorListQuery,
  majorListSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { type CollegeKind, CollegesRepository } from "./colleges.repository.js";
@Injectable()
export class CollegesService {
  constructor(
    @Inject(CollegesRepository) private readonly repository: CollegesRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}
  /** 查看与新增分别计算，前端不能从当前可见学院推断专业新增能力。 */
  async capabilities(
    schoolId: string,
    query: CollegeCapabilitiesQuery,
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
        const view = await this.scopes.resolveStructure(
          actor.identityId,
          "school:college:view",
          schoolId,
        );
        const school = await this.tenants.forSchool(view.schoolId);
        const collegeId = query.collegeId?.toLowerCase();
        if (
          collegeId &&
          !(await this.repository.visible(
            school.db,
            school,
            view,
            "college",
            collegeId,
          ))
        )
          throw new ApiException(90004);
        let canCreateCollege = false,
          canCreateMajor = false;
        try {
          const creation = await this.scopes.resolveStructure(
            actor.identityId,
            "school:college:create",
            schoolId,
          );
          const selection = creation.selection;
          canCreateCollege =
            selection.grades === undefined &&
            selection.collegeIds === undefined &&
            selection.classIds === undefined;
          canCreateMajor =
            !!collegeId &&
            !!(await this.repository.visible(
              school.db,
              school,
              creation,
              "college",
              collegeId,
            ));
        } catch (error) {
          if (
            !(error instanceof ApiException) ||
            ![11101, 90004, 13001, 13002, 13003].includes(error.code)
          )
            throw error;
        }
        if (await this.contexts.isCurrent(revision))
          return collegeCapabilitiesSchema.parse({
            canCreateCollege,
            canCreateMajor,
          });
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("院系新增权限正在变更，请重试");
  }
  /** 详情遵循同一过滤入口，不额外暴露范围外学院或专业。 */
  async read(
    kind: CollegeKind,
    schoolId: string,
    id: string,
    actor: IdentityContext,
  ) {
    const result = await this.list(
      kind,
      schoolId,
      { page: 1, pageSize: 1 },
      actor,
      id,
    );
    const row = result.items[0];
    if (!row) throw new ApiException(90004);
    return row;
  }
  /** 查询与每行动作分别计算范围，结束时检查撤权。 */
  async list(
    kind: CollegeKind,
    schoolId: string,
    query: MajorListQuery,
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
        const scope = await this.scopes.resolveStructure(
          actor.identityId,
          "school:college:view",
          schoolId,
        );
        const school = await this.tenants.forSchool(scope.schoolId);
        const deletedAfter = query.deleted
          ? new Date(
              Date.now() -
                (await this.params.get("recycle.retention_days")) * 86400000,
            )
          : undefined;
        if (
          query.collegeId &&
          !(await this.repository.visible(
            school.db,
            school,
            scope,
            "college",
            query.collegeId.toLowerCase(),
          ))
        )
          throw new ApiException(90004);
        const result = await this.repository.list(
          school,
          scope,
          kind,
          {
            ...query,
            ...(query.collegeId
              ? { collegeId: query.collegeId.toLowerCase() }
              : {}),
          },
          id?.toLowerCase(),
          deletedAfter,
        );
        const actions = new Map<string, Set<string>>();
        const actionNames: readonly ("update" | "delete")[] = query.deleted
          ? ["delete"]
          : ["update", "delete"];
        if (result.items.length)
          for (const action of actionNames) {
            try {
              const s = await this.scopes.resolveStructure(
                actor.identityId,
                `school:college:${action}`,
                schoolId,
              );
              actions.set(
                action,
                await this.repository.allowed(
                  school,
                  s,
                  kind,
                  result.items.map((r) => r.id),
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
        if (await this.contexts.isCurrent(revision))
          return (
            kind === "college" ? collegeListSchema : majorListSchema
          ).parse({
            ...result,
            page: query.page,
            pageSize: query.pageSize,
            items: result.items.map((row) => ({
              ...row,
              deletedAt: row.deletedAt?.toISOString() ?? null,
              allowedActions: (query.deleted
                ? actions.get("delete")?.has(row.id)
                  ? ["restore"]
                  : []
                : ["update", "delete"].filter((a) =>
                    actions.get(a)?.has(row.id),
                  )) as ("update" | "delete" | "restore")[],
            })),
          });
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("院系访问权限正在变更，请重试");
  }
}
