import { Inject, Injectable } from "@nestjs/common";
import type { SubscriptionStatus, VisibleScope } from "@smart-sport/contracts";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import {
  agentSchoolGrants,
  organizations,
  promotionTransfers,
  regions,
  ropePkRooms,
  schoolApps,
  schoolSubscriptionRequests,
  schoolSubscriptions,
  transferRequests,
} from "../../../schema/public.js";

export type SubscriptionCounts = {
  total: number;
  trial: number;
  active: number;
  expiringIn30Days: number;
  grace: number;
};

/**
 * 工作台聚合只读仓储：范围外不返回名单，只回计数。
 * 服务状态有效期与 SubscriptionRepository.list 同一 SQL 口径，避免两个口径漂移。
 */
@Injectable()
export class PortalRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  private effectiveStatus(today: string) {
    const t = schoolSubscriptions;
    return sql<SubscriptionStatus>`CASE WHEN ((${today}::date)<(${t.serviceStart} AT TIME ZONE 'Asia/Shanghai')::date) THEN 'suspended' WHEN ((${today}::date)<=(${t.serviceEnd} AT TIME ZONE 'Asia/Shanghai')::date) THEN CASE WHEN ${t.contractNo} IS NULL THEN 'trial' ELSE 'active' END WHEN ((${today}::date)<=(${t.serviceEnd} AT TIME ZONE 'Asia/Shanghai')::date+${t.graceDays}) THEN 'grace' ELSE 'suspended' END`;
  }

  private scopeCondition(scope: VisibleScope) {
    if (scope.kind === "all-schools") return undefined;
    if (scope.kind === "schools" && scope.schoolIds.length)
      return inArray(schoolSubscriptions.schoolId, scope.schoolIds);
    return sql`false`;
  }

  /** 已开通口径：存在未删除订阅记录（与服务列表同一学校集合）。 */
  async subscriptionCounts(scope: VisibleScope, today: string) {
    const t = schoolSubscriptions;
    const effective = this.effectiveStatus(today);
    const [row] = await this.db
      .select({
        total: sql<number>`count(*)::int`,
        trial: sql<number>`count(*) FILTER (WHERE ${effective}='trial')::int`,
        active: sql<number>`count(*) FILTER (WHERE ${effective}='active')::int`,
        grace: sql<number>`count(*) FILTER (WHERE ${effective}='grace')::int`,
        expiringIn30Days:
          sql<number>`count(*) FILTER (WHERE (${t.serviceEnd} AT TIME ZONE 'Asia/Shanghai')::date BETWEEN ${today}::date AND ${today}::date+30)`.mapWith(
            Number,
          ),
      })
      .from(t)
      .innerJoin(organizations, eq(organizations.id, t.schoolId))
      .innerJoin(regions, eq(regions.code, organizations.regionCode))
      .where(
        and(
          isNull(t.deletedAt),
          isNull(organizations.deletedAt),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          eq(regions.status, 1),
          this.scopeCondition(scope),
        ),
      );
    return {
      total: row?.total ?? 0,
      trial: row?.trial ?? 0,
      active: row?.active ?? 0,
      grace: row?.grace ?? 0,
      expiringIn30Days: Number(row?.expiringIn30Days ?? 0),
    } satisfies SubscriptionCounts;
  }

  /** 辖区启用学校数（不依赖订阅记录）：公司全量、教育局按区划路径。 */
  async enabledSchoolCount(regionPath?: string) {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(organizations)
      .innerJoin(regions, eq(regions.code, organizations.regionCode))
      .where(
        and(
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
          eq(regions.status, 1),
          regionPath
            ? sql`(${regions.path} = ${regionPath} OR ${regions.path} LIKE ${regionPath} || '.%')`
            : undefined,
        ),
      );
    return row?.total ?? 0;
  }

  /** 待审开通申请数：限定在订阅可见学校内（平台管理口径）。 */
  async pendingRequests(scope: VisibleScope) {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schoolSubscriptionRequests)
      .innerJoin(
        organizations,
        eq(organizations.id, schoolSubscriptionRequests.schoolId),
      )
      .where(
        and(
          isNull(schoolSubscriptionRequests.deletedAt),
          eq(schoolSubscriptionRequests.status, "pending"),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
          scope.kind === "all-schools"
            ? undefined
            : scope.kind === "schools" && scope.schoolIds.length
              ? inArray(schoolSubscriptionRequests.schoolId, scope.schoolIds)
              : sql`false`,
        ),
      );
    return row?.total ?? 0;
  }

  /**
   * 区县开通情况：辖区内三级区划下已开通与未开通学校数。
   * 无三级区划时前端不展示该卡（服务层决定），这里只回真实聚合。
   */
  async countyOpenedCounts(regionPath: string) {
    const rows = await this.db
      .select({
        regionCode: regions.code,
        regionName: regions.name,
        total: sql<number>`count(DISTINCT ${organizations.id})::int`,
        opened: sql<number>`count(DISTINCT ${schoolSubscriptions.schoolId}) FILTER (WHERE ${schoolSubscriptions.id} IS NOT NULL)::int`,
      })
      .from(regions)
      .leftJoin(
        organizations,
        and(
          eq(organizations.regionCode, regions.code),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      )
      .leftJoin(
        schoolSubscriptions,
        and(
          eq(schoolSubscriptions.schoolId, organizations.id),
          isNull(schoolSubscriptions.deletedAt),
        ),
      )
      .where(
        and(
          eq(regions.level, 3),
          eq(regions.status, 1),
          sql`(${regions.path} = ${regionPath} OR ${regions.path} LIKE ${regionPath} || '.%')`,
        ),
      )
      .groupBy(regions.code, regions.name, regions.path)
      .orderBy(regions.path);
    return rows;
  }

  /** 代理商有效授权学校数与 30 天内到期授权数（未撤销、有效期内）。 */
  async agentGrantCounts(agentOrgId: string) {
    const now = `now()`;
    const [row] = await this.db
      .select({
        total: sql<number>`count(*)::int`,
        expiring: sql<number>`count(*) FILTER (WHERE ${agentSchoolGrants.validTo} <= now() + interval '30 days')::int`,
      })
      .from(agentSchoolGrants)
      .innerJoin(
        organizations,
        eq(organizations.id, agentSchoolGrants.schoolId),
      )
      .innerJoin(regions, eq(regions.code, organizations.regionCode))
      .where(
        and(
          eq(agentSchoolGrants.agentId, agentOrgId),
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
          sql`${agentSchoolGrants.validFrom} <= ${sql.raw(now)}`,
          sql`${agentSchoolGrants.validTo} > ${sql.raw(now)}`,
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
          eq(regions.status, 1),
        ),
      );
    return { total: row?.total ?? 0, expiring: row?.expiring ?? 0 };
  }

  /** 本部门负责学校：当前身份所在部门的负责范围展开数（公司/教育局用 ScopeService 摘要另算）。 */
  async departmentSchoolCount(orgId: string) {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(organizations)
      .where(
        and(
          eq(organizations.id, orgId),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      );
    return row?.total ?? 0;
  }

  /** 待确认转学：原学校为本校且待确认的转学申请 + 毕业升学转入本校待确认。 */
  async pendingTransfers(schoolId: string) {
    const [outgoing] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(transferRequests)
      .where(
        and(
          eq(transferRequests.fromSchoolId, schoolId),
          eq(transferRequests.status, "pending"),
          isNull(transferRequests.deletedAt),
        ),
      );
    const [incoming] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(promotionTransfers)
      .where(
        and(
          eq(promotionTransfers.toSchoolId, schoolId),
          eq(promotionTransfers.status, "pending"),
          isNull(promotionTransfers.deletedAt),
        ),
      );
    return (outgoing?.total ?? 0) + (incoming?.total ?? 0);
  }

  /** 智能跳绳平台级汇总：已开通跳绳学校数、进行中 PK 房间数与累计 PK 场次。 */
  async ropeSummary(scope: VisibleScope) {
    const [openedRow] = await this.db
      .select({
        openedSchools: sql<number>`count(DISTINCT ${schoolApps.schoolId})::int`,
      })
      .from(schoolApps)
      .innerJoin(organizations, eq(organizations.id, schoolApps.schoolId))
      .where(
        and(
          eq(schoolApps.appCode, "rope"),
          isNull(schoolApps.deletedAt),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
          scope.kind === "all-schools"
            ? undefined
            : scope.kind === "schools" && scope.schoolIds.length
              ? inArray(schoolApps.schoolId, scope.schoolIds)
              : sql`false`,
        ),
      );
    const [pkRow] = await this.db
      .select({
        totalPkRooms: sql<number>`count(*)::int`,
        activePkRooms: sql<number>`count(*) FILTER (WHERE ${ropePkRooms.status} IN ('waiting', 'ready', 'running', 'paused'))::int`,
      })
      .from(ropePkRooms)
      .where(
        and(
          isNull(ropePkRooms.deletedAt),
          scope.kind === "all-schools"
            ? undefined
            : scope.kind === "schools" && scope.schoolIds.length
              ? inArray(ropePkRooms.hostSchoolId, scope.schoolIds)
              : sql`false`,
        ),
      );
    return {
      openedSchools: openedRow?.openedSchools ?? 0,
      activePkRooms: pkRow?.activePkRooms ?? 0,
      totalPkRooms: pkRow?.totalPkRooms ?? 0,
    };
  }

  async bureauBoundary(orgId: string) {
    const [row] = await this.db
      .select({
        regionPath: regions.path,
        regionStatus: regions.status,
        regionCode: organizations.regionCode,
      })
      .from(organizations)
      .leftJoin(regions, eq(regions.code, organizations.regionCode))
      .where(
        and(
          eq(organizations.id, orgId),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      );
    return row;
  }
}
