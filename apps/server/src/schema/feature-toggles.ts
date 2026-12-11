import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

/** 功能开关（T-191）：全局行 target_id 为空，学校/组织行挂对应组织 id。 */
export const featureToggles = pgTable(
  "feature_toggles",
  {
    ...commonColumns(),
    scope: text("scope").$type<"global" | "school" | "org">().notNull(),
    targetId: uuid("target_id"),
    appCode: varchar("app_code", { length: 32 }).notNull(),
    featureCode: varchar("feature_code", { length: 32 }).notNull(),
    enabled: boolean("enabled").notNull().default(true),
  },
  (t) => [
    check(
      "feature_toggles_values",
      sql`version >= 0 AND scope IN ('global','school','org') AND ((scope = 'global' AND target_id IS NULL) OR (scope IN ('school','org') AND target_id IS NOT NULL))`,
    ),
    uniqueIndex("feature_toggles_scope_unique")
      .on(t.scope, t.targetId, t.appCode, t.featureCode)
      .where(sql`${t.deletedAt} IS NULL`),
    index("feature_toggles_app_idx")
      .on(t.appCode, t.featureCode)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
