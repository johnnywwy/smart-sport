import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";
import { studentIndex } from "./student-index.js";

/** 家长绑定码（T-204）：只存哈希，每学生仅一条有效。 */
export const bindCodes = pgTable(
  "bind_codes",
  {
    ...commonColumns(),
    studentIndexId: uuid("student_index_id")
      .notNull()
      .references(() => studentIndex.id),
    /** 绑定码的 SHA-256 十六进制哈希（64 位）。 */
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    check("bind_codes_version_check", sql`${t.version} >= 0`),
    check("bind_codes_hash_check", sql`${t.codeHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "bind_codes_revoked_check",
      sql`${t.revokedAt} IS NULL OR ${t.revokedAt} < ${t.expiresAt}`,
    ),
    uniqueIndex("bind_codes_active_unique")
      .on(t.studentIndexId)
      .where(sql`${t.deletedAt} IS NULL AND ${t.revokedAt} IS NULL`),
    index("bind_codes_index_idx")
      .on(t.studentIndexId)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
