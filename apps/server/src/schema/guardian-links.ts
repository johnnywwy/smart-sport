import { sql } from "drizzle-orm";
import {
  check,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";
import { studentIndex } from "./student-index.js";
import { users } from "./users.js";

export type GuardianRelation = "father" | "mother" | "other";

/** 家长绑定关系（T-204）：未解除最多 4 条，同一家长与同一学生未删除唯一。 */
export const guardianLinks = pgTable(
  "guardian_links",
  {
    ...commonColumns(),
    /** 家长账号 id。 */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    studentIndexId: uuid("student_index_id")
      .notNull()
      .references(() => studentIndex.id),
    relation: text("relation").$type<GuardianRelation>().notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** 解绑时间；为空表示仍有效。 */
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    check("guardian_links_version_check", sql`${t.version} >= 0`),
    check(
      "guardian_links_values",
      sql`${t.relation} IN ('father', 'mother', 'other')`,
    ),
    check(
      "guardian_links_revoked_check",
      sql`${t.revokedAt} IS NULL OR ${t.revokedAt} >= ${t.verifiedAt}`,
    ),
    uniqueIndex("guardian_links_active_unique")
      .on(t.userId, t.studentIndexId)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
