import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  sql,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { alias } from "drizzle-orm/pg-core";
import { DRIZZLE } from "../../../database/registry.js";
import {
  agentSchoolGrants,
  auditLogs,
  departments,
  identities,
  organizations,
  users,
} from "../../../schema/public.js";

const accessorDepartments = alias(departments, "accessor_department");
const accessOrgs = alias(organizations, "accessor_org");

export type AccessorPersonRow = {
  identityId: string;
  name: string;
  kind: "company" | "agent";
  organizationName: string;
  departmentName: string | null;
};

@Injectable()
export class AccessorsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  /** 学校登记存在且启用；不存在与已停用统一 404，与学校守卫口径一致。 */
  async schoolExists(schoolId: string) {
    const [row] = await this.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(
        and(
          eq(organizations.id, schoolId),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      );
    return Boolean(row);
  }

  /** 公司部全部启用身份（分页前先取全量候选，命中在本校的再由服务层按范围计算筛选），
   * 实际可访问数通常受限，候选上限 500 人，超出以当前页返回并在文档说明。 */
  async companyCandidates(limit = 500) {
    const rows = await this.db
      .select({
        identityId: identities.id,
        name: users.realName,
        organizationName: organizations.name,
        departmentName: accessorDepartments.name,
      })
      .from(identities)
      .innerJoin(users, eq(users.id, identities.userId))
      .innerJoin(organizations, eq(organizations.id, identities.orgId))
      .leftJoin(
        accessorDepartments,
        and(
          eq(accessorDepartments.id, identities.departmentId),
          isNull(accessorDepartments.deletedAt),
        ),
      )
      .where(
        and(
          eq(identities.type, "company"),
          eq(identities.status, 1),
          isNull(identities.deletedAt),
          eq(users.status, 1),
          isNull(users.deletedAt),
          eq(organizations.type, "company"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      )
      .orderBy(sql`${users.realName} ASC, ${identities.id} ASC`)
      .limit(limit);
    return rows.map<AccessorPersonRow>((row) => ({
      identityId: row.identityId.toLowerCase(),
      name: row.name,
      kind: "company",
      organizationName: row.organizationName,
      departmentName: row.departmentName,
    }));
  }

  /** 持本校有效授权的全部代理商员工：授权未撤销未删、在有效期内，组织与账号启用。 */
  async agentAccessors(schoolId: string) {
    const rows = await this.db
      .select({
        identityId: identities.id,
        name: users.realName,
        organizationName: organizations.name,
        departmentName: accessorDepartments.name,
        permissions: agentSchoolGrants.permissions,
      })
      .from(agentSchoolGrants)
      .innerJoin(
        organizations,
        and(
          eq(organizations.id, agentSchoolGrants.agentId),
          eq(organizations.type, "agent"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      )
      .innerJoin(
        identities,
        and(
          eq(identities.orgId, agentSchoolGrants.agentId),
          eq(identities.type, "agent"),
          eq(identities.status, 1),
          isNull(identities.deletedAt),
        ),
      )
      .innerJoin(
        users,
        and(
          eq(users.id, identities.userId),
          eq(users.status, 1),
          isNull(users.deletedAt),
        ),
      )
      .leftJoin(
        accessorDepartments,
        and(
          eq(accessorDepartments.id, identities.departmentId),
          isNull(accessorDepartments.deletedAt),
        ),
      )
      .where(
        and(
          eq(agentSchoolGrants.schoolId, schoolId),
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
          lte(agentSchoolGrants.validFrom, sql`now()`),
          gt(agentSchoolGrants.validTo, sql`now()`),
        ),
      )
      .orderBy(sql`${users.realName} ASC, ${identities.id} ASC`);
    return rows;
  }

  /** 最近 30 天外部（非本校）身份对本校的访问审计；只作摘要，不返回变更内容。 */
  async accessRecords(
    schoolId: string,
    input: { page: number; pageSize: number },
  ) {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const condition = and(
      eq(auditLogs.schoolId, schoolId),
      gte(auditLogs.createdAt, since),
      sql`EXISTS (SELECT 1 FROM public.identities i WHERE i.id = ${auditLogs.identityId} AND i.org_id <> ${schoolId})`,
    );
    const [items, [total]] = await Promise.all([
      this.db
        .select({
          log: auditLogs,
          operatorName: users.realName,
          identityType: identities.type,
          organizationName: accessOrgs.name,
        })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.userId))
        .leftJoin(identities, eq(identities.id, auditLogs.identityId))
        .leftJoin(accessOrgs, eq(accessOrgs.id, auditLogs.orgId))
        .where(condition)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize),
      this.db.select({ value: count() }).from(auditLogs).where(condition),
    ]);
    return { items, total: total?.value ?? 0 };
  }

  /** 批量标出本页记录中属于敏感查看动作者；动作名与学生/教师敏感查看审计保持一致，不查变更明文。 */
  async sensitiveIds(ids: string[]) {
    if (!ids.length) return new Set<string>();
    const rows = await this.db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(
        and(
          inArray(auditLogs.id, ids),
          inArray(auditLogs.action, [
            "student.sensitive.view",
            "teacher.sensitive.view",
          ]),
        ),
      );
    return new Set(rows.map((row) => row.id.toLowerCase()));
  }
}
