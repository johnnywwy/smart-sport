import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import {
  academicYears,
  agentSchoolGrants,
  auditLogs,
  organizations,
} from "../../../schema/public.js";

export type AgentGrantRow = typeof agentSchoolGrants.$inferSelect;
export type AgentGrantTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];

@Injectable()
export class AgentGrantsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  transaction<T>(callback: (tx: AgentGrantTransaction) => Promise<T>) {
    return this.db.transaction(callback);
  }

  async organization(id: string) {
    const [row] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, id), isNull(organizations.deletedAt)));
    return row;
  }

  /** 当前学年结束日期；没有当前学年时不接受长期或跨学年授权。 */
  async currentYearEnd() {
    const [row] = await this.db
      .select({ endDate: academicYears.endDate })
      .from(academicYears)
      .where(
        and(eq(academicYears.isCurrent, true), isNull(academicYears.deletedAt)),
      );
    return row?.endDate;
  }

  /** 学校可授权的代理商：已启用且未删除的代理商组织。 */
  agents() {
    return this.db
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(
        and(
          eq(organizations.type, "agent"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      )
      .orderBy(organizations.name);
  }

  async list(params: {
    schoolId: string;
    status?: "active" | "expired" | "revoked";
    page: number;
    pageSize: number;
  }) {
    const statusFilter =
      params.status === "revoked"
        ? sql`${agentSchoolGrants.revokedAt} IS NOT NULL`
        : params.status === "active"
          ? and(
              isNull(agentSchoolGrants.revokedAt),
              lte(agentSchoolGrants.validFrom, sql`now()`),
              gt(agentSchoolGrants.validTo, sql`now()`),
            )
          : params.status === "expired"
            ? and(
                isNull(agentSchoolGrants.revokedAt),
                or(
                  lte(agentSchoolGrants.validTo, sql`now()`),
                  gt(agentSchoolGrants.validFrom, sql`now()`),
                ),
              )
            : undefined;
    const where = and(
      eq(agentSchoolGrants.schoolId, params.schoolId),
      isNull(agentSchoolGrants.deletedAt),
      statusFilter,
    );
    const items = await this.db
      .select({ grant: agentSchoolGrants, agentName: organizations.name })
      .from(agentSchoolGrants)
      .innerJoin(organizations, eq(organizations.id, agentSchoolGrants.agentId))
      .where(where)
      .orderBy(desc(agentSchoolGrants.createdAt), desc(agentSchoolGrants.id))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);
    const [total] = await this.db
      .select({ value: count() })
      .from(agentSchoolGrants)
      .where(where);
    return { items, total: total?.value ?? 0 };
  }

  async byId(schoolId: string, id: string) {
    const [row] = await this.db
      .select({ grant: agentSchoolGrants, agentName: organizations.name })
      .from(agentSchoolGrants)
      .innerJoin(organizations, eq(organizations.id, agentSchoolGrants.agentId))
      .where(
        and(
          eq(agentSchoolGrants.id, id),
          eq(agentSchoolGrants.schoolId, schoolId),
          isNull(agentSchoolGrants.deletedAt),
        ),
      );
    return row;
  }

  /** 未撤销的授权（含尚未生效或已过期）；用于唯一性预检。 */
  async existing(agentId: string, schoolId: string) {
    const [row] = await this.db
      .select({ id: agentSchoolGrants.id })
      .from(agentSchoolGrants)
      .where(
        and(
          eq(agentSchoolGrants.agentId, agentId),
          eq(agentSchoolGrants.schoolId, schoolId),
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
        ),
      );
    return row;
  }

  /** 守卫用：代理商对该校当前有效的授权，未撤销且在有效期内。 */
  async active(agentId: string, schoolId: string) {
    const [row] = await this.db
      .select({
        id: agentSchoolGrants.id,
        permissions: agentSchoolGrants.permissions,
      })
      .from(agentSchoolGrants)
      .where(
        and(
          eq(agentSchoolGrants.agentId, agentId),
          eq(agentSchoolGrants.schoolId, schoolId),
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
          lte(agentSchoolGrants.validFrom, sql`now()`),
          gt(agentSchoolGrants.validTo, sql`now()`),
        ),
      );
    return row;
  }

  async create(
    tx: AgentGrantTransaction,
    values: typeof agentSchoolGrants.$inferInsert,
  ) {
    const [row] = await tx.insert(agentSchoolGrants).values(values).returning();
    return row;
  }

  async update(
    tx: AgentGrantTransaction,
    params: {
      id: string;
      schoolId: string;
      version: number;
      permissions: string[];
      validFrom: Date;
      validTo: Date;
      actorId: string;
    },
  ) {
    const [row] = await tx
      .update(agentSchoolGrants)
      .set({
        permissions: params.permissions,
        validFrom: params.validFrom,
        validTo: params.validTo,
        updatedBy: params.actorId,
        updatedAt: new Date(),
        version: sql`${agentSchoolGrants.version} + 1`,
      })
      .where(
        and(
          eq(agentSchoolGrants.id, params.id),
          eq(agentSchoolGrants.schoolId, params.schoolId),
          eq(agentSchoolGrants.version, params.version),
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
        ),
      )
      .returning();
    return row;
  }

  async revoke(
    tx: AgentGrantTransaction,
    params: {
      id: string;
      schoolId: string;
      version: number;
      reason: string;
      actorId: string;
    },
  ) {
    const now = new Date();
    const [row] = await tx
      .update(agentSchoolGrants)
      .set({
        revokedAt: now,
        revokedBy: params.actorId,
        revokeReason: params.reason,
        updatedBy: params.actorId,
        updatedAt: now,
        version: sql`${agentSchoolGrants.version} + 1`,
      })
      .where(
        and(
          eq(agentSchoolGrants.id, params.id),
          eq(agentSchoolGrants.schoolId, params.schoolId),
          eq(agentSchoolGrants.version, params.version),
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
        ),
      )
      .returning();
    return row;
  }

  audit(tx: AgentGrantTransaction, input: typeof auditLogs.$inferInsert) {
    return tx.insert(auditLogs).values(input);
  }

  /** 待办续期钩子用：在调用方事务内读未撤销授权行（带版本供条件延期）。 */
  async byIdInTx(tx: AgentGrantTransaction, id: string) {
    const [row] = await tx
      .select()
      .from(agentSchoolGrants)
      .where(
        and(
          eq(agentSchoolGrants.id, id),
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
        ),
      )
      .for("update");
    return row;
  }

  /** 待办续期钩子用：在调用方事务内读当前学年结束日。 */
  async currentYearEndInTx(tx: AgentGrantTransaction) {
    const [row] = await tx
      .select({ endDate: academicYears.endDate })
      .from(academicYears)
      .where(
        and(eq(academicYears.isCurrent, true), isNull(academicYears.deletedAt)),
      );
    return row?.endDate;
  }

  /** 待办续期钩子用：仅改到期日并递增版本，权限与生效时间不动。 */
  async extendValidTo(
    tx: AgentGrantTransaction,
    params: {
      id: string;
      schoolId: string;
      version: number;
      validTo: Date;
      actorId: string;
    },
  ) {
    const [row] = await tx
      .update(agentSchoolGrants)
      .set({
        validTo: params.validTo,
        updatedBy: params.actorId,
        updatedAt: new Date(),
        version: sql`${agentSchoolGrants.version} + 1`,
      })
      .where(
        and(
          eq(agentSchoolGrants.id, params.id),
          eq(agentSchoolGrants.schoolId, params.schoolId),
          eq(agentSchoolGrants.version, params.version),
          isNull(agentSchoolGrants.revokedAt),
          isNull(agentSchoolGrants.deletedAt),
        ),
      )
      .returning();
    return row;
  }
}
