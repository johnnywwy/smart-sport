import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { alias } from "drizzle-orm/pg-core";
import { DRIZZLE } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  agentSchoolGrants,
  auditLogs,
  organizations,
  todos,
} from "../../../schema/public.js";

export type AgentGrantExpiryTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];

const schoolOrgs = alias(organizations, "expiry_school");
const agentOrgs = alias(organizations, "expiry_agent");

export type ExpiringGrantRow = {
  id: string;
  schoolId: string;
  schoolName: string;
  agentId: string;
  agentName: string;
  permissions: string[];
  validFrom: Date;
  validTo: Date;
  version: number;
};

/**
 * 代理商授权到期扫描仓储：只读窗口行与待办去重判断，写入一律走调用方事务。
 * 待办唯一索引（type + ref_type + ref_id 且 pending）是最终去重屏障，
 * 本仓储的服务层预检只为少写无效行，双跑时靠唯一索引与 onConflict 兜底。
 */
@Injectable()
export class AgentGrantExpiryRepository {
  constructor(@Inject(DRIZZLE) private readonly database: NodePgDatabase) {}

  transaction<T>(callback: (tx: AgentGrantExpiryTransaction) => Promise<T>) {
    return this.database.transaction(callback);
  }

  /** 7 天内到期（当前仍有效）的未撤销授权，按到期日与主键稳定排序。 */
  async expiringWithin(days: number) {
    const rows = await this.database
      .select({
        id: agentSchoolGrants.id,
        schoolId: agentSchoolGrants.schoolId,
        agentId: agentSchoolGrants.agentId,
        permissions: agentSchoolGrants.permissions,
        validFrom: agentSchoolGrants.validFrom,
        validTo: agentSchoolGrants.validTo,
        version: agentSchoolGrants.version,
        schoolName: schoolOrgs.name,
        agentName: agentOrgs.name,
      })
      .from(agentSchoolGrants)
      .innerJoin(schoolOrgs, eq(agentSchoolGrants.schoolId, schoolOrgs.id))
      .innerJoin(agentOrgs, eq(agentSchoolGrants.agentId, agentOrgs.id))
      .where(
        and(
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
          lte(agentSchoolGrants.validFrom, sql`now()`),
          gt(agentSchoolGrants.validTo, sql`now()`),
          lte(
            agentSchoolGrants.validTo,
            sql`now() + (${days} || ' days')::interval`,
          ),
        ),
      )
      .orderBy(asc(agentSchoolGrants.validTo), asc(agentSchoolGrants.id));
    return rows as ExpiringGrantRow[];
  }

  /** 已到期的未撤销授权（守卫已直接拒绝，本扫描只补审计留痕）。 */
  async expiredUnrevoked() {
    const rows = await this.database
      .select({
        id: agentSchoolGrants.id,
        schoolId: agentSchoolGrants.schoolId,
        agentId: agentSchoolGrants.agentId,
        permissions: agentSchoolGrants.permissions,
        validFrom: agentSchoolGrants.validFrom,
        validTo: agentSchoolGrants.validTo,
        version: agentSchoolGrants.version,
        schoolName: schoolOrgs.name,
        agentName: agentOrgs.name,
      })
      .from(agentSchoolGrants)
      .innerJoin(schoolOrgs, eq(agentSchoolGrants.schoolId, schoolOrgs.id))
      .innerJoin(agentOrgs, eq(agentSchoolGrants.agentId, agentOrgs.id))
      .where(
        and(
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
          lte(agentSchoolGrants.validTo, sql`now()`),
        ),
      )
      .orderBy(asc(agentSchoolGrants.validTo), asc(agentSchoolGrants.id));
    return rows as ExpiringGrantRow[];
  }

  /** 该授权是否已有一条待处理续期待办（服务层预检，最终以唯一索引为准）。 */
  async hasPendingRenewal(tx: AgentGrantExpiryTransaction, grantId: string) {
    const [row] = await tx
      .select({ id: todos.id })
      .from(todos)
      .where(
        and(
          eq(todos.type, "agent_grant_renewal"),
          eq(todos.refType, "agent_school_grant"),
          eq(todos.refId, grantId),
          eq(todos.status, "pending"),
          isNull(todos.deletedAt),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  /** 在调用方事务内登记续期待办；唯一冲突时返回 undefined 表示已被并发登记。 */
  async createTodo(
    tx: AgentGrantExpiryTransaction,
    input: typeof todos.$inferInsert,
  ) {
    const [row] = await tx
      .insert(todos)
      .values(input)
      .onConflictDoNothing()
      .returning();
    return row;
  }

  /** 到期审计是否已登记：按动作+对象+到期日去重，每条授权只留痕一次。 */
  async hasExpiryAudit(
    tx: AgentGrantExpiryTransaction,
    grantId: string,
    validTo: Date,
  ) {
    const [row] = await tx
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, "agentGrant.expired"),
          eq(auditLogs.targetType, "agent_school_grant"),
          eq(auditLogs.targetId, grantId),
          sql`${auditLogs.changes} ->> 'validTo' = ${validTo.toISOString()}`,
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async audit(
    tx: AgentGrantExpiryTransaction,
    input: typeof auditLogs.$inferInsert,
  ) {
    return auditWriter.write(tx, input);
  }
}
