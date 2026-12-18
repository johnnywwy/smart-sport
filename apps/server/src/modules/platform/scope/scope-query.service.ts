import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  actionSchema,
  appDefinitions,
  type DataScopeOption,
  type DeclaredPermissionCode,
  type ExtraScope,
  extraScopesSchema,
  type IdentityVisibleQuery,
  identityTypeSchema,
  identityVisibleSchema,
  type ScopePreviewRequest,
  type ScopeSchoolsQuery,
  schoolIdentityVisibleSchema,
  scopePermissionSchema,
  scopePreviewSchema,
  scopeSchoolsSchema,
} from "@smart-sport/contracts";
import { withinRoleCeiling } from "@smart-sport/domain";
import { ApiException, invalidRequest } from "../../../api-response.js";
// 直引服务文件打断与 data-scope 的整包循环：整包导入会让该类在部分加载顺序下未初始化。
import { SchoolDataScopeService } from "../../school/data-scope/school-data-scope.service.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import { MembersService } from "../members/index.js";
import { RolesService } from "../roles/index.js";
import { ScopeRepository } from "./scope.repository.js";
import { ScopeService } from "./scope.service.js";
import { ScopeQueryRepository } from "./scope-query.repository.js";

@Injectable()
export class ScopeQueryService {
  constructor(
    @Inject(ScopeQueryRepository)
    private readonly repository: ScopeQueryRepository,
    @Inject(ScopeRepository) private readonly calculation: ScopeRepository,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(MembersService) private readonly members: MembersService,
    @Inject(RolesService) private readonly roles: RolesService,
    @Inject(SchoolDataScopeService)
    private readonly schoolScopes: SchoolDataScopeService,
  ) {}
  /** 列表按所需动作过滤，行操作继续使用各自的独立范围。 */
  schools(actor: IdentityContext, query: ScopeSchoolsQuery) {
    return this.stable(actor, async (fresh) => {
      const scope = await this.scopes.resolve(
        fresh.identityId,
        query.permission,
      );
      const list = await this.repository.schools(scope, query);
      return scopeSchoolsSchema.parse({
        ...list,
        items: await this.actions(fresh, query.permission, list.items),
      });
    });
  }
  /** 组织成员查询只读目标的真实配置，不允许从请求传入较宽角色或部门。 */
  visible(actor: IdentityContext, id: string, query: IdentityVisibleQuery) {
    return this.stable(actor, async (fresh) => {
      const orgId = (query.orgId ?? fresh.orgId).toLowerCase();
      await this.members.resolveOrganization(
        fresh,
        orgId,
        false,
        "org:member:view",
      );
      id = id.toLowerCase();
      if (!(await this.repository.identity(orgId, id)))
        throw new ApiException(90004);
      const target = await this.contexts.load(id);
      const calculated = await this.scopes.explain(
        target,
        target.permissions.get(query.permission),
      );
      const list = await this.repository.schools(calculated.scope, query);
      const rows = await this.repository.roleRows(
        orgId,
        target.identityType,
        target.roleIds,
      );
      const contributing = await this.contributions(rows, query.permission);
      return identityVisibleSchema.parse({
        ...list,
        ...calculated.summary,
        identityId: id,
        permission: query.permission,
        permissionName: this.permissionName(query.permission),
        roles: contributing,
        items: await this.actions(target, query.permission, list.items),
      });
    });
  }
  /** 校内成员实际可见：目标须在当前组织内且为本校成员；按所选动作数命中班级与学生。 */
  schoolVisible(
    actor: IdentityContext,
    id: string,
    query: IdentityVisibleQuery,
  ) {
    return this.stable(actor, async (fresh) => {
      const orgId = (query.orgId ?? fresh.orgId).toLowerCase();
      await this.members.resolveOrganization(
        fresh,
        orgId,
        false,
        "org:member:view",
      );
      id = id.toLowerCase();
      if (!(await this.repository.identity(orgId, id)))
        throw new ApiException(90004);
      const target = await this.contexts.load(id);
      if (target.orgType !== "school" || target.orgId !== orgId)
        throw new ApiException(90004);
      if (!query.permission.startsWith("school:"))
        throw new ApiException(12004);
      const permission = query.permission;
      const counts = await this.schoolScopes.visibleCounts(
        id,
        permission,
        orgId,
      );
      const rows = await this.repository.roleRows(
        orgId,
        target.identityType,
        target.roleIds,
      );
      const contributing = await this.contributions(rows, permission);
      const option = target.permissions.get(permission);
      return schoolIdentityVisibleSchema.parse({
        identityId: id,
        schoolId: orgId,
        permission,
        permissionName: this.permissionName(permission),
        dataScope: option ?? null,
        roles: contributing,
        classCount: counts.classCount,
        studentCount: counts.studentCount,
        steps: [
          {
            kind: "visible",
            name: "与角色数据范围相交后的实际可见行政班",
            schoolCount: counts.classCount,
          },
          {
            kind: "selection",
            name: "同一范围内的班级学生",
            schoolCount: counts.studentCount,
          },
        ],
      });
    });
  }
  /** 未保存草稿只计算；选择预览与身份实际范围明确区分，不写库或缓存草稿。 */
  preview(actor: IdentityContext, input: ScopePreviewRequest) {
    return this.stable(actor, async (fresh) => {
      const orgId = (input.orgId ?? fresh.orgId).toLowerCase();
      await this.members.resolveOrganization(
        fresh,
        orgId,
        false,
        "org:role:view",
      );
      const org = await this.calculation.organization(orgId);
      if (!org) throw new ApiException(90004);
      const selections = input.scopes.map((s) => ({
        ...s,
        value:
          s.type === "school" || s.type === "college"
            ? s.value.toLowerCase()
            : s.value,
      }));
      const normalized = extraScopesSchema.safeParse(selections);
      if (!normalized.success) throw invalidRequest(normalized.error.issues);
      await this.validateSelection(org, orgId, normalized.data);
      const supported =
        org.type === "company" || org.type === "bureau" || org.type === "agent";
      if (input.mode === "selection") {
        if (org.type === "school") {
          const classCount = await this.schoolScopes.previewClassCount(
            fresh.identityId,
            orgId,
            normalized.data,
          );
          return scopePreviewSchema.parse({
            schoolCount: classCount,
            supported: true,
            dataScope: null,
            warnings: [],
            steps: [
              {
                kind: "selection",
                name: "所选年级与学院命中的行政班",
                schoolCount: classCount,
              },
            ],
          });
        }
        const schoolCount =
          org.type === "agent"
            ? (await this.repository.agentSchoolIds(orgId)).filter((id) =>
                selections.some((s) => s.value.toLowerCase() === id),
              ).length
            : await this.scopes.countSelection(orgId, selections);
        return scopePreviewSchema.parse({
          schoolCount,
          supported,
          dataScope: null,
          warnings: supported ? [] : ["unsupported_identity"],
          steps: [
            {
              kind: "selection",
              name: "所选范围与组织外边界相交后的去重学校",
              schoolCount,
            },
          ],
        });
      }
      const departmentId = input.departmentId?.toLowerCase() ?? null;
      if (
        departmentId &&
        !(await this.calculation.department(orgId, departmentId))
      )
        throw new ApiException(90004);
      const ids = input.roleIds.map((id) => id.toLowerCase());
      const rows = await this.repository.roleRows(orgId, org.type, ids);
      if (rows.length !== ids.length) throw new ApiException(90004);
      const grants = await this.roles.resolve(ids);
      for (const row of rows) {
        const entries = grants.filter((g) => g.roleId === row.id);
        const first = entries[0];
        if (!first) throw new ApiException(90004);
        if (!withinRoleCeiling(entries, first.scope, fresh.permissions))
          throw new ApiException(11102);
      }
      const permissions = await this.roles.permissions(ids);
      const option = permissions.get(input.permission);
      const { summary } = await this.scopes.explain(
        {
          ...fresh,
          orgId,
          identityType: identityTypeSchema.parse(org.type),
          departmentId,
        },
        option,
        selections,
      );
      return scopePreviewSchema.parse(summary);
    });
  }
  private async validateSelection(
    org: NonNullable<Awaited<ReturnType<ScopeRepository["organization"]>>>,
    orgId: string,
    selections: ExtraScope[],
  ) {
    if (!selections.length) return;
    if (org.type === "school") {
      if (selections.some((s) => s.type !== "grade" && s.type !== "college"))
        throw new ApiException(12004);
      return;
    }
    if (
      !["company", "bureau", "agent"].includes(org.type) ||
      selections.some((s) => s.type !== "school" && s.type !== "region") ||
      (org.type === "agent" && selections.some((s) => s.type !== "school"))
    )
      throw new ApiException(12004);
    if (org.type === "bureau" && (!org.regionPath || org.regionStatus !== 1))
      throw new ApiException(90004);
    const rows = await this.repository.validSelection(selections);
    if (org.type === "agent") {
      const granted = await this.repository.agentSchoolIds(orgId);
      if (
        !granted ||
        selections.some((s) => !granted.includes(s.value.toLowerCase()))
      )
        throw new ApiException(90004);
    }
    if (
      rows.length !== selections.length ||
      rows.some(
        (r) =>
          org.type === "bureau" &&
          r.path !== org.regionPath &&
          !r.path.startsWith(`${org.regionPath}.`),
      )
    )
      throw new ApiException(90004);
  }
  private async contributions(
    rows: { id: string; name: string }[],
    permission: DeclaredPermissionCode,
  ) {
    const result: { id: string; name: string; dataScope: DataScopeOption }[] =
      [];
    for (const row of rows) {
      const dataScope = (await this.roles.permissions([row.id])).get(
        permission,
      );
      if (dataScope) result.push({ ...row, dataScope });
    }
    return result;
  }
  private async actions<T extends { id: string }>(
    context: IdentityContext,
    permission: DeclaredPermissionCode,
    rows: T[],
  ) {
    const prefix = permission.slice(0, permission.lastIndexOf(":"));
    const scopes = new Map<
      string,
      Awaited<ReturnType<ScopeService["resolve"]>>
    >();
    for (const action of actionSchema.options) {
      const code = scopePermissionSchema.safeParse(`${prefix}:${action}`);
      if (code.success && context.permissions.has(code.data))
        scopes.set(
          action,
          await this.scopes.resolve(context.identityId, code.data),
        );
    }
    return rows.map((row) => ({
      ...row,
      allowedActions: [...scopes]
        .filter(
          ([, scope]) =>
            scope.kind === "all-schools" ||
            (scope.kind === "schools" && scope.schoolIds.includes(row.id)),
        )
        .map(([action]) => action),
    }));
  }
  private permissionName(permission: DeclaredPermissionCode) {
    const [app, feature, action] = permission.split(":");
    const definition = appDefinitions.find((a) => a.code === app);
    const name =
      Object.entries(definition?.features ?? {}).find(
        ([key]) => key === feature,
      )?.[1].name ?? "学校业务";
    const names = {
      view: "查看",
      create: "新增",
      update: "修改",
      delete: "删除",
      import: "导入",
      export: "导出",
      approve: "审核",
      sensitive: "查看敏感信息",
      "reset-password": "重置密码",
      submit: "提交打卡",
      publish: "发布成绩",
      bind: "绑定",
      control: "控场",
      sync_score: "转存成绩",
    };
    return `${name} · ${names[actionSchema.parse(action)]}`;
  }
  private async stable<T>(
    actor: IdentityContext,
    read: (fresh: IdentityContext) => Promise<T>,
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      try {
        const result = await read(context);
        if (await this.contexts.isCurrent(revision)) return result;
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("数据范围正在变更，请重试");
  }
}
