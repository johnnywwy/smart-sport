import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type CreateCollege,
  type CreateMajor,
  collegeMutationResultSchema,
  type DeleteCollegeResource,
  type RestoreCollegeResource,
  type UpdateCollege,
  type UpdateMajor,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { SchoolStructureScope } from "../../../infra/tenant/scope-filter.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { type CollegeKind, CollegesRepository } from "./colleges.repository.js";
export type CollegeWrite = {
  kind: CollegeKind;
  action: "create" | "update" | "delete" | "restore";
  schoolId: string;
  id?: string;
  input:
    | CreateCollege
    | CreateMajor
    | UpdateCollege
    | UpdateMajor
    | DeleteCollegeResource
    | RestoreCollegeResource;
};
type Metadata = { traceId: string; ip: string; userAgent: string };
@Injectable()
export class CollegeMutationsService {
  constructor(
    @Inject(CollegesRepository) private readonly repository: CollegesRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}
  /** 幂等重放前检查当前动作范围，不能用旧成功键绕过撤权。 */
  async authorize(request: CollegeWrite, actor: IdentityContext) {
    await this.run(request, actor);
  }
  /** 写事务重新鉴权、锁关联、乐观锁写入并同事务审计。 */
  async write(
    request: CollegeWrite,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    try {
      return await this.run(request, actor, metadata);
    } catch (error) {
      const cause = (error as { cause?: unknown }).cause ?? error;
      if (
        (cause as { code?: string }).code === "23505" &&
        [
          "colleges_name_active_unique",
          "majors_college_name_active_unique",
        ].includes((cause as { constraint?: string }).constraint ?? "")
      )
        throw new ApiException(90001, {
          fields: {
            name: [
              request.kind === "college"
                ? "学院名称已存在"
                : "本学院已存在同名专业",
            ],
          },
        });
      throw error;
    }
  }
  private allowsNewCollege(scope: SchoolStructureScope) {
    const s = scope.selection;
    return (
      s.grades === undefined &&
      s.collegeIds === undefined &&
      s.classIds === undefined
    );
  }
  private async run(
    request: CollegeWrite,
    actor: IdentityContext,
    metadata?: Metadata,
  ) {
    const { kind, action, input } = request;
    const schoolId = request.schoolId.toLowerCase(),
      id = request.id?.toLowerCase();
    // 恢复只允许保留期内的已删行，与列表口径一致；直调过期行按不存在处理。
    const deletedBoundary =
      action === "restore"
        ? new Date(
            Date.now() -
              (await this.params.get("recycle.retention_days")) * 86400000,
          )
        : undefined;
    const known = await this.tenants.forSchool(schoolId);
    return this.repository.transactionFor(known.datasourceKey, async (tx) => {
      const tenant = await this.repository.lockFor(
        known.datasourceKey,
        tx,
        schoolId,
      );
      if (known.datasourceKey === "default" && tenant?.status !== "active")
        throw new ApiException(90004);
      const { context: fresh, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      if (
        fresh.userId !== actor.userId ||
        fresh.tokenVersion !== actor.tokenVersion
      )
        throw new ApiException(10005);
      const permissionAction = action === "restore" ? "delete" : action;
      const scope = await this.scopes.resolveStructure(
        actor.identityId,
        `school:college:${permissionAction}`,
        schoolId,
      );
      const school = await this.tenants.forSchool(schoolId);
      const visible = id
        ? await this.repository.visible(
            tx,
            school,
            scope,
            kind,
            id,
            deletedBoundary,
          )
        : undefined;
      if (action !== "create" && !visible) throw new ApiException(90004);
      if (
        kind === "college" &&
        action === "create" &&
        !this.allowsNewCollege(scope)
      )
        throw new ApiException(90004);
      const newParent =
        kind === "major" && "collegeId" in input
          ? input.collegeId.toLowerCase()
          : undefined;
      const oldParent =
        visible && "collegeId" in visible ? visible.collegeId : undefined;
      const parents = [
        ...new Set(
          [newParent, oldParent].filter(
            (p): p is string => typeof p === "string",
          ),
        ),
      ];
      if (
        parents.length &&
        (await this.repository.lockParents(tx, school, scope, parents))
          .length !== parents.length
      )
        throw new ApiException(90004);
      const before =
        id && metadata
          ? await this.repository.target(
              tx,
              school,
              scope,
              kind,
              id,
              deletedBoundary,
            )
          : visible;
      if (action !== "create" && !before) throw new ApiException(90004);
      if (before && "collegeId" in before && before.collegeId !== oldParent)
        throw new ApiException(90002);
      if (!metadata) {
        if (!(await this.contexts.isCurrent(revision)))
          throw new ServiceUnavailableException("院系权限正在变更，请重试");
        return;
      }
      if (before && (!("version" in input) || input.version !== before.version))
        throw new ApiException(90002);
      if (
        before &&
        (action === "delete" ||
          (kind === "major" && newParent !== oldParent)) &&
        (await this.repository.hasChildren(
          tx,
          school,
          kind,
          before.id,
          action === "update",
        ))
      )
        throw new ApiException(20106);
      const data =
        action === "delete" || action === "restore"
          ? null
          : kind === "college"
            ? {
                name: (input as CreateCollege).name,
                sort: (input as CreateCollege).sort,
              }
            : {
                name: (input as CreateMajor).name,
                collegeId: newParent as string,
              };
      const targetId = id ?? v7();
      const row =
        action === "create" && data
          ? await this.repository.create(
              tx,
              school,
              kind,
              targetId,
              data,
              actor.identityId,
            )
          : await this.repository.update(
              tx,
              school,
              scope,
              kind,
              targetId,
              (input as DeleteCollegeResource).version,
              data,
              actor.identityId,
              action === "restore",
            );
      if (!row) throw new ApiException(90002);
      if (!(await this.contexts.isCurrent(revision)))
        throw new ServiceUnavailableException("院系权限正在变更，请重试");
      const prev: Record<string, unknown> = before ?? {},
        next: Record<string, unknown> = row;
      const fields =
        kind === "college"
          ? ["name", "sort", "deletedAt"]
          : ["name", "collegeId", "deletedAt"];
      await this.repository.auditWrite(tx, known.datasourceKey, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: fresh.orgId,
        schoolId,
        action: `school.${kind}.${action === "restore" ? "restore" : action}`,
        targetType: kind,
        targetId,
        changes: Object.fromEntries(
          fields
            .filter(
              (f) =>
                JSON.stringify(prev[f] ?? null) !==
                JSON.stringify(next[f] ?? null),
            )
            .map((f) => [f, [prev[f] ?? null, next[f] ?? null]]),
        ),
        ...metadata,
        createdAt: new Date(),
      });
      return collegeMutationResultSchema.parse({
        id: row.id,
        version: row.version,
      });
    });
  }
}
