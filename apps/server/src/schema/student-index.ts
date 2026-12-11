import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";
import { organizations } from "./organizations.js";
import { users } from "./users.js";

export type StudentIndexStatus = "studying" | "transferred_out" | "graduated";

export type StudentIndexHistoryEntry = {
  schoolId: string;
  studentId: string;
  status: StudentIndexStatus;
  at: string;
};

export const studentIndex = pgTable(
  "student_index",
  {
    ...commonColumns(),
    idHash: varchar("id_hash", { length: 64 }).notNull(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => organizations.id),
    studentId: uuid("student_id").notNull(),
    userId: uuid("user_id").references(() => users.id),
    status: text("status").$type<StudentIndexStatus>().notNull(),
    history: jsonb("history")
      .$type<StudentIndexHistoryEntry[]>()
      .notNull()
      .default([]),
  },
  (t) => [
    check("student_index_version_check", sql`${t.version} >= 0`),
    check("student_index_hash_check", sql`${t.idHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "student_index_status_check",
      sql`${t.status} IN ('studying','transferred_out','graduated')`,
    ),
    check(
      "student_index_history_check",
      sql`jsonb_typeof(${t.history}) = 'array'`,
    ),
    uniqueIndex("student_index_studying_hash_unique")
      .on(t.idHash)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'studying'`),
    index("student_index_id_hash_idx")
      .on(t.idHash)
      .where(sql`${t.deletedAt} IS NULL`),
    index("student_index_school_student_idx")
      .on(t.schoolId, t.studentId)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
