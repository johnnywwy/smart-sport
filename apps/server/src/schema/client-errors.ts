import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

/** 前端自报错误（T-194）：服务端脱敏后落库，按内容指纹去重累加次数。 */
export const clientErrors = pgTable(
  "client_errors",
  {
    ...commonColumns(),
    fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
    kind: varchar("kind", { length: 16 })
      .$type<"render" | "window" | "promise">()
      .notNull(),
    message: text("message").notNull(),
    stack: text("stack"),
    route: varchar("route", { length: 200 }),
    userAgent: varchar("user_agent", { length: 300 }),
    identityId: uuid("identity_id"),
    orgId: uuid("org_id"),
    schoolId: uuid("school_id"),
    traceId: uuid("trace_id"),
    occurrences: integer("occurrences").notNull().default(1),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "client_errors_values",
      sql`version >= 0 AND kind IN ('render','window','promise') AND length(message) BETWEEN 1 AND 500 AND occurrences >= 1`,
    ),
    uniqueIndex("client_errors_fingerprint_unique")
      .on(t.fingerprint)
      .where(sql`${t.deletedAt} IS NULL`),
    index("client_errors_seen_idx")
      .on(t.lastSeenAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
