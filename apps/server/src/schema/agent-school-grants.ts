import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

/** 学校把可见范围与权限上限授予代理商；撤销或到期后下一次请求即不可见。 */
export const agentSchoolGrants = pgTable(
  "agent_school_grants",
  {
    ...commonColumns(),
    agentId: uuid("agent_id").notNull(),
    schoolId: uuid("school_id").notNull(),
    permissions: text("permissions").array().notNull(),
    validFrom: timestamp("valid_from", { withTimezone: true })
      .notNull()
      .defaultNow(),
    validTo: timestamp("valid_to", { withTimezone: true }).notNull(),
    grantedBy: uuid("granted_by"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by"),
    revokeReason: text("revoke_reason"),
  },
  (t) => [
    check(
      "agent_school_grants_values",
      sql`${t.version} >= 0 AND cardinality(${t.permissions}) > 0 AND ${t.validFrom} <= ${t.validTo}`,
    ),
    uniqueIndex("agent_school_grants_active_unique")
      .on(t.agentId, t.schoolId)
      .where(sql`${t.revokedAt} IS NULL AND ${t.deletedAt} IS NULL`),
    index("agent_school_grants_school_idx")
      .on(t.schoolId, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("agent_school_grants_agent_idx")
      .on(t.agentId)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
