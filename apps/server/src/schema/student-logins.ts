import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";
import { organizations } from "./organizations.js";
import { studentIndex } from "./student-index.js";
import { users } from "./users.js";

/** 学生登录映射（T-204）：学校 + 学号定位系统账号，未删除唯一。 */
export const studentLogins = pgTable(
  "student_logins",
  {
    ...commonColumns(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => organizations.id),
    /** 学号在本校唯一；仓储写入前统一 trim，大小写按原样保存，登录时同样 trim 后精确匹配。 */
    studentNo: varchar("student_no", { length: 64 }).notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    studentIndexId: uuid("student_index_id")
      .notNull()
      .references(() => studentIndex.id),
    syncState: text("sync_state")
      .$type<"ready" | "stale">()
      .notNull()
      .default("ready"),
  },
  (t) => [
    check("student_logins_version_check", sql`${t.version} >= 0`),
    check(
      "student_logins_values",
      sql`length(btrim(${t.studentNo})) > 0 AND ${t.syncState} IN ('ready', 'stale')`,
    ),
    uniqueIndex("student_logins_active_unique")
      .on(t.schoolId, t.studentNo)
      .where(sql`${t.deletedAt} IS NULL`),
    index("student_logins_user_idx")
      .on(t.userId)
      .where(sql`${t.deletedAt} IS NULL`),
    index("student_logins_index_idx")
      .on(t.studentIndexId)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
