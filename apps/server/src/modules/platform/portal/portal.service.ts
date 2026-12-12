import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  DeclaredPermissionCode,
  PortalKpi,
  PortalKpis,
  VisibleScope,
} from "@smart-sport/contracts";
import { shanghaiDate } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import { SchoolDataScopeService } from "../../school/data-scope/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import { ScopeService } from "../scope/index.js";
import { PortalRepository } from "./portal.repository.js";

/**
 * 工作台指标（spec 13 §2）：登录即可用，不设单独权限门槛；
 * 每项按对应数据动作的范围统计，无该动作权限时收口为 0，不返回范围外数量。
 * 平台管理模块仅公司可达（菜单层已限制），服务层再核对身份类型。
 */
@Injectable()
export class PortalService {
  constructor(
    @Inject(PortalRepository) private readonly repository: PortalRepository,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(SchoolDataScopeService)
    private readonly schoolScopes: SchoolDataScopeService,
  ) {}

  async kpis(
    actor: IdentityContext,
    module: "base" | "platform-admin" | "rope",
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      try {
        const result = await this.build(context, module);
        if (await this.contexts.isCurrent(revision)) return result;
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("工作台数据正在变更，请重试");
  }

  private async build(
    actor: IdentityContext,
    module: "base" | "platform-admin" | "rope",
  ): Promise<PortalKpis> {
    const today = shanghaiDate(new Date());
    if (module === "rope") {
      const scope: VisibleScope | null =
        actor.identityType === "school" || actor.identityType === "teacher"
          ? { kind: "schools", schoolIds: [actor.orgId] }
          : await this.tryResolve(actor, "rope:device:view");
      const summary = scope
        ? await this.repository.ropeSummary(scope)
        : { openedSchools: 0, activePkRooms: 0, totalPkRooms: 0 };
      const items: PortalKpi[] =
        actor.identityType === "school" || actor.identityType === "teacher"
          ? [
              {
                key: "rope-active-pk",
                label: "进行中 PK",
                value: summary.activePkRooms,
                href: "/m/rope/competitions",
              },
              {
                key: "rope-total-pk",
                label: "累计 PK 场次",
                value: summary.totalPkRooms,
                href: "/m/rope/competitions",
              },
            ]
          : [
              {
                key: "rope-opened-schools",
                label: "已开通跳绳学校",
                value: summary.openedSchools,
                href: "/m/rope/devices",
              },
              {
                key: "rope-active-pk",
                label: "进行中 PK 房间",
                value: summary.activePkRooms,
                href: "/m/rope/competitions",
              },
              {
                key: "rope-total-pk",
                label: "累计 PK 场次",
                value: summary.totalPkRooms,
                href: "/m/rope/competitions",
              },
            ];
      return { module, items };
    }
    if (module === "platform-admin") {
      if (actor.identityType !== "company") throw new ApiException(90004);
      const scope = await this.tryResolve(actor, "platform:subscription:view");
      const counts = scope
        ? await this.repository.subscriptionCounts(scope, today)
        : {
            total: 0,
            trial: 0,
            active: 0,
            grace: 0,
            expiringIn30Days: 0,
          };
      const pending = scope ? await this.repository.pendingRequests(scope) : 0;
      return {
        module,
        items: [
          {
            key: "opened-schools",
            label: "已开通学校",
            value: counts.total,
            href: "/m/platform-admin/subscriptions",
          },
          {
            key: "trial",
            label: "试用中",
            value: counts.trial,
            href: "/m/platform-admin/subscriptions",
          },
          {
            key: "expiring-30d",
            label: "30 天内到期",
            value: counts.expiringIn30Days,
            href: "/m/platform-admin/subscriptions",
          },
          {
            key: "pending-onboarding",
            label: "待审核开通",
            value: pending,
            href: "/m/platform-admin/school-onboarding",
          },
        ],
      };
    }

    switch (actor.identityType) {
      case "company": {
        const scope = await this.tryResolve(actor, "ops:school:view");
        const total = scope ? await this.repository.enabledSchoolCount() : 0;
        const subScope = await this.tryResolve(
          actor,
          "platform:subscription:view",
        );
        const counts = subScope
          ? await this.repository.subscriptionCounts(subScope, today)
          : null;
        const pending = subScope
          ? await this.repository.pendingRequests(subScope)
          : 0;
        const items: PortalKpi[] = [
          {
            key: "schools",
            label: "负责学校",
            value: scope ? total : 0,
            href: "/m/base/schools",
          },
          {
            key: "trial",
            label: "试用中",
            value: counts?.trial ?? 0,
            href: "/m/base/schools",
          },
          {
            key: "expiring-30d",
            label: "30 天内到期",
            value: counts?.expiringIn30Days ?? 0,
            href: "/m/base/schools",
          },
          {
            key: "pending-onboarding",
            label: "待审核开通",
            value: pending,
            href: "/m/platform-admin/school-onboarding",
          },
        ];
        return { module, items };
      }
      case "bureau": {
        const boundary = await this.repository.bureauBoundary(actor.orgId);
        const path =
          boundary?.regionStatus === 1
            ? (boundary.regionPath ?? undefined)
            : undefined;
        const scope = await this.tryResolve(actor, "ops:school:view");
        const total =
          scope && path !== undefined
            ? await this.repository.enabledSchoolCount(path)
            : scope
              ? await this.repository.enabledSchoolCount()
              : 0;
        const subScope = await this.tryResolve(
          actor,
          "platform:subscription:view",
        );
        const counts = subScope
          ? await this.repository.subscriptionCounts(subScope, today)
          : null;
        const counties = path
          ? await this.repository.countyOpenedCounts(path)
          : [];
        const openedCounties = counties.filter((c) => c.opened > 0).length;
        const items: PortalKpi[] = [
          {
            key: "schools",
            label: "辖区学校",
            value: total,
            href: "/m/base/schools",
          },
          {
            key: "opened-schools",
            label: "已开通平台学校",
            value: counts?.total ?? 0,
            href: "/m/base/schools",
          },
        ];
        // 区县开通情况只在确有三级区划聚合时给出数值，避免 0 误导为“都未开通”。
        if (counties.length > 0 && scope) {
          items.push({
            key: "county-opened",
            label: "区县开通情况",
            value: openedCounties,
            href: "/m/base/schools",
          });
        }
        return { module, items };
      }
      case "agent": {
        const grants = await this.repository.agentGrantCounts(actor.orgId);
        // 本部门负责学校：用 ops 学校查看范围摘要数（ScopeService.tryResolve 收口）。
        const scope = await this.tryResolve(actor, "ops:school:view");
        const deptCount = scope ? await this.deptSchoolCount(actor) : 0;
        return {
          module,
          items: [
            {
              key: "authorized-schools",
              label: "授权学校",
              value: grants.total,
              href: "/m/base/schools",
            },
            {
              key: "expiring-grants",
              label: "即将到期的授权",
              value: grants.expiring,
              href: "/m/base/agent-grants",
            },
            {
              key: "dept-schools",
              label: "本部门负责学校",
              value: deptCount,
              href: "/m/base/schools",
            },
          ],
        };
      }
      case "school":
      case "teacher": {
        const schoolId = actor.orgId;
        const counts = await this.schoolCounts(actor, schoolId);
        const pendingTransfers = actor.permissions.has("school:transfer:view")
          ? await this.repository.pendingTransfers(schoolId)
          : 0;
        if (actor.identityType === "teacher") {
          return {
            module,
            items: [
              {
                key: "teaching-classes",
                label: "任教班级",
                value: counts.classCount,
                href: "/m/base/classes",
              },
              {
                key: "teaching-students",
                label: "任教学生",
                value: counts.studentCount,
                href: "/m/base/students",
              },
            ],
          };
        }
        return {
          module,
          items: [
            {
              key: "classes",
              label: "班级",
              value: counts.classCount,
              href: "/m/base/classes",
            },
            {
              key: "students",
              label: "学生",
              value: counts.studentCount,
              href: "/m/base/students",
            },
            {
              key: "teachers",
              label: "教师",
              value: counts.teacherCount,
              href: "/m/base/teachers",
            },
            {
              key: "pending-transfers",
              label: "待确认转学",
              value: pendingTransfers,
              href: "/m/base/transfers",
            },
          ],
        };
      }
      default:
        // student/parent 在后台端由 IdentityContext 拦截（11004），此处仅兜底。
        return { module, items: [] };
    }
  }

  /** 无权限时返回 null 收口（ScopeService.resolve 无权限抛 11101）。 */
  private async tryResolve(
    actor: IdentityContext,
    permission: DeclaredPermissionCode,
  ): Promise<VisibleScope | null> {
    if (!actor.permissions.has(permission)) return null;
    try {
      return await this.scopes.resolve(actor.identityId, permission);
    } catch (error) {
      if (error instanceof ApiException && error.code === 11101) return null;
      throw error;
    }
  }

  private async deptSchoolCount(actor: IdentityContext) {
    // 代理商本部门负责学校用其有效授权学校中落在 ops 查看范围内的数；
    // tryResolve 已收口，这里用授权总数与范围交集的近似不可行，改为范围本身计数。
    const scope = await this.tryResolve(actor, "ops:school:view");
    if (!scope) return 0;
    if (scope.kind === "all-schools")
      return this.repository.enabledSchoolCount();
    if (scope.kind === "schools") return scope.schoolIds.length;
    if (scope.kind === "school") return 1;
    return 0;
  }

  private async schoolCounts(
    actor: IdentityContext,
    schoolId: string,
  ): Promise<{
    classCount: number;
    studentCount: number;
    teacherCount: number;
  }> {
    // visibleCounts 内部按当前学年学期与行范围计数，与列表同一口径；
    // 无日历或无权限动作时在上层收口。本校身份无对应 view 动作则记 0。
    const safe = async (
      permission: DeclaredPermissionCode,
    ): Promise<{
      classCount: number;
      studentCount: number;
      teacherCount: number;
    } | null> => {
      if (!actor.permissions.has(permission)) return null;
      try {
        return await this.schoolScopes.visibleCounts(
          actor.identityId,
          permission,
          schoolId,
        );
      } catch (error) {
        if (
          error instanceof ApiException &&
          (error.code === 11101 || error.code === 90004)
        )
          return null;
        throw error;
      }
    };
    const classResult = await safe("school:class:view");
    const studentResult = await safe("school:student:view");
    const teacherResult = await safe("school:teacher:view");
    return {
      classCount: classResult?.classCount ?? 0,
      studentCount: studentResult?.studentCount ?? 0,
      teacherCount: teacherResult?.teacherCount ?? 0,
    };
  }
}
