import { Inject, Injectable } from "@nestjs/common";
import {
  appDefinitions,
  type CreateRole,
  type DataScopeOption,
  moduleDefinitions,
  type ResetRole,
  rolePreviewSchema,
  roleSummarySchema,
  type SaveRoleGrants,
} from "@smart-sport/contracts";
import { diffRoleGrants, expandGrant } from "@smart-sport/domain";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { IdentityContextService } from "../identity-context/index.js";
import { NavigationRepository } from "../navigation/index.js";
import { AdministratorService, RolesService } from "../roles/index.js";
import { ScopeService } from "../scope/index.js";
import {
  RoleManagementRepository,
  type RoleTransaction,
} from "./role-management.repository.js";
import {
  grantsFitIdentity,
  type RoleActor,
  type RoleMetadata,
  withinRoleCeiling,
} from "./role-policy.js";
import { RoleReader } from "./role-reader.js";

@Injectable()
export class RoleManagementService {
  constructor(
    @Inject(RolesService) private readonly roles: RolesService,
    @Inject(AdministratorService)
    private readonly administrators: AdministratorService,
    @Inject(RoleManagementRepository)
    private readonly repository: RoleManagementRepository,
    @Inject(RoleReader) private readonly reader: RoleReader,
    @Inject(IdentityContextService)
    private readonly context: IdentityContextService,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(NavigationRepository)
    private readonly navigation: NavigationRepository,
  ) {}

  /** 返回当前组织适用的内置角色和本组织自定义角色。 */
  list(actor: RoleActor, identityType?: string) {
    return this.repository.transaction(async (tx) => {
      const rows = (await this.repository.list(tx, actor)).filter(
        (row) => !identityType || row.identityType === identityType,
      );
      const result = [];
      for (const row of rows)
        result.push(
          roleSummarySchema.parse(await this.reader.detail(tx, actor, row)),
        );
      return result;
    });
  }
  detail(id: string, actor: RoleActor) {
    return this.repository.transaction(async (tx) =>
      this.reader.detail(tx, actor, await this.load(tx, id, actor)),
    );
  }
  /** 基于内置角色创建，不复制授权行，后续继续继承模板最终值。 */
  async create(input: CreateRole, actor: RoleActor, metadata: RoleMetadata) {
    const result = await this.repository.transaction(async (tx) => {
      actor = await this.currentActor(tx, actor, "org:role:create");
      const base = await this.load(tx, input.baseRoleId, actor);
      if (base.kind !== "preset") throw new ApiException(90004);
      const values = await this.reader.values(tx, actor, base);
      if (!withinRoleCeiling(values.grants, input.dataScope, actor.permissions))
        throw new ApiException(11102);
      const id = v7();
      const row = await this.repository.insert(tx, {
        id,
        kind: "custom",
        baseRoleId: base.id,
        identityType: base.identityType,
        orgId: actor.orgId,
        code: `custom-${id}`,
        name: input.name,
        dataScope: input.dataScope,
        createdBy: actor.identityId,
        updatedBy: actor.identityId,
      });
      const after = await this.reader.detail(tx, actor, row);
      await this.audit(tx, actor, metadata, "role.create", id, null, after);
      return after;
    });
    await this.context.invalidate();
    return result;
  }
  /** 整体提交只存相对基础角色最终值的差异，版本冲突不产生副作用。 */
  async save(
    id: string,
    input: SaveRoleGrants,
    actor: RoleActor,
    metadata: RoleMetadata,
  ) {
    return this.change(id, input, actor, metadata, false);
  }
  async reset(
    id: string,
    input: ResetRole,
    actor: RoleActor,
    metadata: RoleMetadata,
  ) {
    return this.change(id, input, actor, metadata, true);
  }
  private async change(
    id: string,
    input: SaveRoleGrants | ResetRole,
    actor: RoleActor,
    metadata: RoleMetadata,
    reset: boolean,
  ) {
    const result = await this.repository.transaction(async (tx) => {
      actor = await this.currentActor(tx, actor, "org:role:update");
      const row = await this.load(tx, id, actor);
      if (row.kind !== "custom") throw new ApiException(11105);
      if (actor.roleIds.includes(id)) throw new ApiException(11103);
      if (row.version !== input.version) throw new ApiException(90002);
      const value = await this.reader.values(tx, actor, row);
      const grants = "grants" in input ? input.grants : value.inherited;
      const scope = "dataScope" in input ? input.dataScope : value.baseScope;
      // 修改高于自身的已有角色同样会绕过分级管理；先后值均需满足权限上限。
      if (
        !withinRoleCeiling(value.grants, value.dataScope, actor.permissions) ||
        !withinRoleCeiling(grants, scope, actor.permissions) ||
        !grantsFitIdentity(grants, row.identityType)
      )
        throw new ApiException(11102);
      const protectedOrgs = await this.administrators.beforeRoleChange(tx, id);
      const before = await this.reader.detail(tx, actor, row);
      const updated = await this.repository.update(
        tx,
        row,
        actor,
        scope,
        input.version,
      );
      if (!updated) throw new ApiException(90002);
      const differences = diffRoleGrants(value.inherited, grants);
      await this.repository.replaceGrants(
        tx,
        id,
        differences.map((entry) => ({
          appCode: entry.app,
          featureCode: entry.feature,
          level: entry.grant.level,
          actions: entry.grant.level === "custom" ? entry.grant.actions : null,
        })),
      );
      await this.administrators.assertRetained(tx, protectedOrgs);
      const after = await this.reader.detail(tx, actor, updated);
      await this.audit(
        tx,
        actor,
        metadata,
        reset ? "role.reset" : "role.update",
        id,
        before,
        after,
      );
      return after;
    });
    await this.context.invalidate();
    return result;
  }

  /** 角色预览：用单个角色的最终档位展开权限码，按模块声明计算可见菜单（与登录后导航同源），估算当前组织可见学校数。 */
  async preview(id: string, actor: RoleActor) {
    return this.repository.transaction(async (tx) => {
      const row = await this.load(tx, id, actor);
      const value = await this.reader.values(tx, actor, row);
      const permissions = new Set<string>();
      for (const entry of value.grants) {
        const app = appDefinitions.find((item) => item.code === entry.app);
        const declared = app?.features[
          entry.feature as keyof typeof app.features
        ] as { actions: readonly string[] } | undefined;
        if (!declared) continue;
        for (const code of expandGrant(
          {
            app: app!.code,
            feature: entry.feature,
            actions: [...declared.actions],
          } as never,
          entry.grant,
        ))
          permissions.add(code);
      }
      const overrides = await this.navigation.overrides();
      const hidden = new Set(
        overrides
          .filter((item) => item.hidden !== undefined && item.hidden)
          .map((item) => `${item.appCode}:${item.menuKey}`),
      );
      const modules = moduleDefinitions
        .filter((module) =>
          (module.identityTypes as readonly string[]).includes(
            row.identityType,
          ),
        )
        .flatMap((module) => {
          const groups = module.groups.flatMap((group) => {
            const menus = group.menus.flatMap((menu) => {
              const visible = menu.features.some((feature) => {
                const app = appDefinitions.find(
                  (item) => item.code === feature.app,
                );
                const declared = app?.menus.filter(
                  (item) => item.feature === feature.feature,
                );
                if (
                  !declared?.some(
                    (item) =>
                      !hidden.has(`${feature.app}:${item.key}`) &&
                      permissions.has(`${feature.app}:${feature.feature}:view`),
                  )
                )
                  return false;
                return true;
              });
              if (!visible) return [];
              const override = overrides.find(
                (item) =>
                  item.menuKey === menu.key &&
                  menu.features.some(
                    (feature) => feature.app === item.appCode,
                  ) &&
                  item.displayName,
              );
              return [
                {
                  key: menu.key,
                  name: override?.displayName ?? menu.name,
                  path: menu.path,
                },
              ];
            });
            return menus.length
              ? [{ key: group.key, name: group.name, menus }]
              : [];
          });
          return groups.length
            ? [{ code: module.code, name: module.name, groups }]
            : [];
        });
      const estimatedSchoolCount = await this.estimateSchools(
        actor,
        value.dataScope,
        row.identityType,
      );
      return rolePreviewSchema.parse({
        roleId: row.id,
        identityType: row.identityType,
        modules,
        estimatedSchoolCount,
      });
    });
  }

  private async estimateSchools(
    actor: RoleActor,
    scope: DataScopeOption,
    roleIdentityType: string,
  ) {
    // 学校组织固定 1 所；公司/教育局/代理商用 ScopeService.explain 的真实边界展开，
    // 身份类型按被预览角色的身份类型（预览不借操作人身份），部门用操作人所在部门的路径近似仅作估算，
    // personal 档与真实登录一致返回本人额外负责的并集计数来源（此处无具体成员，返回部门展开的 0 边界）。
    if (actor.orgType === "school") return 1;
    if (scope === "personal") return 0;
    const summary = await this.scopes.explain(
      {
        orgId: actor.orgId,
        identityId: actor.identityId,
        identityType: roleIdentityType as never,
        departmentId: null,
      },
      scope,
      [],
    );
    return summary.summary.schoolCount;
  }

  private async load(tx: RoleTransaction, id: string, actor: RoleActor) {
    const row = await this.repository.find(tx, actor, id);
    if (!row) throw new ApiException(90004);
    return row;
  }
  private async currentActor(
    tx: RoleTransaction,
    actor: RoleActor,
    required: "org:role:create" | "org:role:update",
  ) {
    // Guard 在排队取事务锁之前执行；拿锁后重读，避免沿用已撤销的权限或角色绑定。
    const roleIds = (await this.repository.assignedRoles(tx, actor)).map(
      (row) => row.id,
    );
    const permissions = new Map(await this.roles.permissions(roleIds, tx));
    if (!permissions.has(required)) throw new ApiException(11101);
    return { ...actor, roleIds, permissions };
  }
  private audit(
    tx: RoleTransaction,
    actor: RoleActor,
    metadata: RoleMetadata,
    action: string,
    id: string,
    before: unknown,
    after: unknown,
  ) {
    return this.repository.audit(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: actor.orgId,
      action,
      targetType: "role",
      targetId: id,
      changes: { before, after },
      ...metadata,
      createdAt: new Date(),
    });
  }
}
