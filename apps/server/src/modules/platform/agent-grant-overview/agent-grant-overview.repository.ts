import { Inject, Injectable } from "@nestjs/common";
import type {
  AgentGrantOverviewQuery,
  VisibleScope,
} from "@smart-sport/contracts";
import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { alias } from "drizzle-orm/pg-core";
import { DRIZZLE } from "../../../database/registry.js";
import { agentSchoolGrants, organizations } from "../../../schema/public.js";

const schools = alias(organizations, "overview_school");
const agents = alias(organizations, "overview_agent");

/**
 * 平台总览仓储：只读查询公共授权表，SQL 层按可见学校集合收口。
 * 范围外学校不拼条件、不返回任何行，避免数量与名称泄露。
 */
@Injectable()
export class AgentGrantOverviewRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  /**
   * 导出专用全量取数：与列表共用同一筛选条件，但不分页，避免导出条数被
   * 页面页大小限制。范围仍由 SQL 层按可见学校集合收口。
   */
  async exportList(scope: VisibleScope, query: AgentGrantOverviewQuery) {
    const where = this.where(scope, query);
    return this.db
      .select({
        grant: agentSchoolGrants,
        schoolName: schools.name,
        agentName: agents.name,
      })
      .from(agentSchoolGrants)
      .innerJoin(schools, eq(schools.id, agentSchoolGrants.schoolId))
      .innerJoin(agents, eq(agents.id, agentSchoolGrants.agentId))
      .where(where)
      .orderBy(desc(agentSchoolGrants.createdAt), desc(agentSchoolGrants.id));
  }

  private where(scope: VisibleScope, query: AgentGrantOverviewQuery) {
    const keyword = query.keyword?.replace(/[\\%_]/g, "\\$&");
    const statusFilter =
      query.status === "revoked"
        ? sql`${agentSchoolGrants.revokedAt} IS NOT NULL`
        : query.status === "active"
          ? and(
              isNull(agentSchoolGrants.revokedAt),
              lte(agentSchoolGrants.validFrom, sql`now()`),
              gt(agentSchoolGrants.validTo, sql`now()`),
            )
          : query.status === "expired"
            ? and(
                isNull(agentSchoolGrants.revokedAt),
                or(
                  lte(agentSchoolGrants.validTo, sql`now()`),
                  gt(agentSchoolGrants.validFrom, sql`now()`),
                ),
              )
            : undefined;
    const where = and(
      isNull(agentSchoolGrants.deletedAt),
      eq(schools.type, "school"),
      eq(agents.type, "agent"),
      scope.kind === "all-schools"
        ? undefined
        : scope.kind === "schools" && scope.schoolIds.length
          ? inArray(agentSchoolGrants.schoolId, scope.schoolIds)
          : sql`false`,
      query.schoolId
        ? eq(agentSchoolGrants.schoolId, query.schoolId.toLowerCase())
        : undefined,
      query.agentId
        ? eq(agentSchoolGrants.agentId, query.agentId.toLowerCase())
        : undefined,
      keyword
        ? or(
            sql`${schools.name} ILIKE ${`%${keyword}%`}`,
            sql`${agents.name} ILIKE ${`%${keyword}%`}`,
          )
        : undefined,
      statusFilter,
    );
    return where;
  }

  async list(scope: VisibleScope, query: AgentGrantOverviewQuery) {
    const where = this.where(scope, query);
    const items = await this.db
      .select({
        grant: agentSchoolGrants,
        schoolName: schools.name,
        agentName: agents.name,
      })
      .from(agentSchoolGrants)
      .innerJoin(schools, eq(schools.id, agentSchoolGrants.schoolId))
      .innerJoin(agents, eq(agents.id, agentSchoolGrants.agentId))
      .where(where)
      .orderBy(desc(agentSchoolGrants.createdAt), desc(agentSchoolGrants.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const [total] = await this.db
      .select({ value: count() })
      .from(agentSchoolGrants)
      .innerJoin(schools, eq(schools.id, agentSchoolGrants.schoolId))
      .innerJoin(agents, eq(agents.id, agentSchoolGrants.agentId))
      .where(where);
    return { items, total: total?.value ?? 0 };
  }
}
