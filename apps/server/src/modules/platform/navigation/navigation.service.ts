import { Inject, Injectable } from "@nestjs/common";
import {
  type AppDefinition,
  appDefinitions,
  availableAppsSchema,
  type CurrentMenusQuery,
  currentMenusSchema,
} from "@smart-sport/contracts";
import { buildMenuTree } from "@smart-sport/domain";
import { ClsService } from "nestjs-cls";
import { ApiException } from "../../../api-response.js";
import { FeatureTogglesRepository } from "../feature-toggles/index.js";
import type { IdentityContext } from "../identity-context/index.js";
import { SubscriptionStateService } from "../subscription/index.js";
import { NavigationRepository } from "./navigation.repository.js";

@Injectable()
export class NavigationService {
  constructor(
    @Inject(NavigationRepository)
    private readonly repository: NavigationRepository,
    @Inject(ClsService) private readonly cls: ClsService,
    @Inject(SubscriptionStateService)
    private readonly subscriptions: SubscriptionStateService,
    @Inject(FeatureTogglesRepository)
    private readonly toggles: FeatureTogglesRepository,
  ) {}

  /** 当前身份至少有一个启用功能的查看权限时，门户才展示该应用。 */
  async available() {
    const context = this.context();
    const { permissions, exportOnly } =
      await this.subscriptions.ownPermissions(context);
    const [apps, features] = await Promise.all([
      this.repository.apps(),
      this.repository.features(),
    ]);
    const toggleRows = await this.toggles.allForOrg(context.orgId);
    return availableAppsSchema.parse(
      apps
        .filter((app) => {
          const declared: AppDefinition | undefined = appDefinitions.find(
            ({ code }) => code === app.code,
          );
          return (
            declared?.identityTypes.includes(context.identityType) &&
            app.identityTypes.includes(context.identityType) &&
            features.some(
              (feature) =>
                feature.appCode === app.code &&
                declared.features[feature.code]?.actions.includes("view") &&
                feature.actions.includes("view") &&
                (permissions.has(`${app.code}:${feature.code}:view`) ||
                  (exportOnly &&
                    permissions.has(`${app.code}:${feature.code}:export`))) &&
                !this.isClosed(toggleRows, app.code, feature.code ?? ""),
            )
          );
        })
        .sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code)),
    );
  }

  /** 菜单只读取声明内的已启用条目，并应用用户的显示覆盖。 */
  async current(query: CurrentMenusQuery) {
    if (!(await this.available()).some(({ code }) => code === query.app))
      return [];
    const context = this.context();
    const { permissions, exportOnly } =
      await this.subscriptions.ownPermissions(context);
    const declared: AppDefinition | undefined = appDefinitions.find(
      ({ code }) => code === query.app,
    );
    const rows = await this.repository.menus(query.app, context.client);
    const toggleRows = await this.toggles.allForOrg(context.orgId);
    const collegeVisible =
      context.orgType !== "school" ||
      (await this.repository.isUniversity(context.orgId));
    // 移动端基础标签（首页、消息、我的）随登录态可见，不依赖业务功能权限；
    // 运动、成绩、班级等业务标签仍按对应功能 view 权限与功能开关过滤。
    const mobileBaseKeys = new Set(["m-home", "m-messages", "m-profile"]);
    const visible = rows.filter(
      ({ menu, override }) =>
        !this.isClosed(toggleRows, query.app, menu.featureCode) &&
        !override?.hidden &&
        (query.app !== "school" ||
          menu.featureCode !== "college" ||
          collegeVisible) &&
        declared?.menus.some(
          (item) => item.key === menu.key && item.feature === menu.featureCode,
        ) &&
        (mobileBaseKeys.has(menu.key) ||
          permissions.has(`${query.app}:${menu.featureCode}:view`) ||
          (exportOnly &&
            permissions.has(`${query.app}:${menu.featureCode}:export`))),
    );
    return currentMenusSchema.parse(
      buildMenuTree(
        visible.map(({ menu, override }) => ({
          key: menu.key,
          parentKey: menu.parentKey,
          name: override?.displayName ?? menu.name,
          path: menu.path,
          icon: override?.icon ?? menu.icon,
          sort: override?.sort ?? menu.sort,
        })),
      ),
    );
  }

  /** 已关闭判定：组织/学校行优先于全局行；行不存在默认开启。school/org 同目标时取 org 优先。 */
  private isClosed(
    rows: Awaited<ReturnType<FeatureTogglesRepository["allForOrg"]>>,
    appCode: string,
    featureCode: string,
  ) {
    const candidates = rows.filter(
      (r) => r.appCode === appCode && r.featureCode === featureCode,
    );
    const org = candidates.find((r) => r.scope === "org");
    if (org) return !org.enabled;
    const school = candidates.find((r) => r.scope === "school");
    if (school) return !school.enabled;
    const global = candidates.find((r) => r.scope === "global");
    return global ? !global.enabled : false;
  }

  private context() {
    const context = this.cls.get<IdentityContext | undefined>(
      "identityContext",
    );
    if (!context) throw new ApiException(10005);
    return context;
  }
}
