import type {
  RolloverOptions,
  RolloverStatus,
  RolloverTotals,
} from "@smart-sport/contracts";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

/** 每校每次学年切换：options 与 created_ids 保存可重跑、可撤回所需的稳定数据。 */
export const schoolRollovers = pgTable(
  "school_rollovers",
  {
    ...commonColumns(),
    academicYearId: uuid("academic_year_id").notNull(),
    schoolId: uuid("school_id").notNull(),
    status: text("status").$type<RolloverStatus>().notNull().default("pending"),
    options: jsonb("options")
      .$type<RolloverOptions>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    summary: jsonb("summary").$type<RolloverTotals>(),
    createdIds: jsonb("created_ids").notNull().default(sql`'{}'::jsonb`),
    taskId: uuid("task_id"),
    confirmedBy: uuid("confirmed_by"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    undoDeadline: timestamp("undo_deadline", { withTimezone: true }),
    undoneBy: uuid("undone_by"),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    failureReason: text("failure_reason"),
  },
  (t) => [
    uniqueIndex("school_rollovers_active_unique")
      .on(t.schoolId, t.academicYearId)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} <> 'undone'`),
    index("school_rollovers_school_idx")
      .on(t.schoolId, t.status, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    check(
      "school_rollovers_values",
      sql`${t.version} >= 0 AND ${t.status} IN ('pending','running','done','failed','undoing','undone')`,
    ),
    check(
      "school_rollovers_lifecycle",
      sql`(${t.status} IN ('done','undoing','undone')) = (${t.confirmedAt} IS NOT NULL) AND (${t.status} <> 'undone' OR ${t.undoneAt} IS NOT NULL)`,
    ),
  ],
);
