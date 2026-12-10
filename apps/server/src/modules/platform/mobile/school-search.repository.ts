import { Inject, Injectable } from "@nestjs/common";
import { shanghaiDate, subscriptionStatus } from "@smart-sport/domain";
import { and, asc, eq, ilike, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import {
  organizations,
  regions,
  schoolSubscriptions,
} from "../../../schema/public.js";

/**
 * 学校搜索仓储（T-205）：公开接口只返回已启用、未删除、区划启用的学校，
 * 服务状态不在 SQL 里写死，由服务层用 subscriptionStatus 统一判断，
 * 避免与后台服务口径漂移；停服学校不出现在结果中，不泄漏其存在。
 */
@Injectable()
export class SchoolSearchRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  async searchEnabledSchools(keyword: string) {
    const pattern = `%${keyword.replace(/[\\%_]/g, "\\$&")}%`;
    const rows = await this.db
      .select({
        schoolId: organizations.id,
        name: organizations.name,
        regionName: regions.name,
        subscription: {
          serviceStart: schoolSubscriptions.serviceStart,
          serviceEnd: schoolSubscriptions.serviceEnd,
          graceDays: schoolSubscriptions.graceDays,
          contractNo: schoolSubscriptions.contractNo,
        },
      })
      .from(organizations)
      .leftJoin(regions, eq(regions.code, organizations.regionCode))
      .leftJoin(
        schoolSubscriptions,
        and(
          eq(schoolSubscriptions.schoolId, organizations.id),
          isNull(schoolSubscriptions.deletedAt),
        ),
      )
      .where(
        and(
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
          ilike(organizations.name, pattern),
          sql`(${regions.code} IS NULL OR ${regions.status} = 1)`,
        ),
      )
      .orderBy(asc(organizations.name), asc(organizations.id))
      .limit(40);
    const today = shanghaiDate(new Date());
    return rows
      .filter(
        (row) => subscriptionStatus(row.subscription, today) !== "suspended",
      )
      .slice(0, 20)
      .map((row) => ({
        schoolId: row.schoolId,
        name: row.name,
        regionName: row.regionName ?? "",
      }));
  }

  /** 登录前复核学校仍可服务：组织启用且订阅未停服；不存在或停服都返回 null。 */
  async findServingSchool(schoolId: string) {
    const [row] = await this.db
      .select({
        schoolId: organizations.id,
        subscription: {
          serviceStart: schoolSubscriptions.serviceStart,
          serviceEnd: schoolSubscriptions.serviceEnd,
          graceDays: schoolSubscriptions.graceDays,
          contractNo: schoolSubscriptions.contractNo,
        },
      })
      .from(organizations)
      .leftJoin(
        schoolSubscriptions,
        and(
          eq(schoolSubscriptions.schoolId, organizations.id),
          isNull(schoolSubscriptions.deletedAt),
        ),
      )
      .where(
        and(
          eq(organizations.id, schoolId),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    const today = shanghaiDate(new Date());
    return subscriptionStatus(row.subscription, today) === "suspended"
      ? null
      : row;
  }
}
