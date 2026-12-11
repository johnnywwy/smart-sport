import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  type PgColumn,
  type PgSchema,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../../database/common-columns.js";

export function createSchoolScoreTables(
  schema: PgSchema,
  present: {
    students: { id: PgColumn };
  },
) {
  const scoreItems = schema.table(
    "score_items",
    {
      ...commonColumns(),
      sportItemCode: text("sport_item_code").notNull(),
      unit: text("unit").notNull(),
      enabled: boolean("enabled").notNull().default(true),
      sort: integer("sort").notNull().default(0),
    },
    (t) => [
      check("score_items_version_check", sql`${t.version} >= 0`),
      check(
        "score_items_code_check",
        sql`length(btrim(${t.sportItemCode})) > 0`,
      ),
      check("score_items_unit_check", sql`length(btrim(${t.unit})) > 0`),
      uniqueIndex("score_items_code_active_unique")
        .on(t.sportItemCode)
        .where(sql`${t.deletedAt} IS NULL`),
      index("score_items_enabled_idx")
        .on(t.enabled, t.sort)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  const scoreStandards = schema.table(
    "score_standards",
    {
      ...commonColumns(),
      sportItemCode: text("sport_item_code").notNull(),
      gender: integer("gender").$type<0 | 1 | 2>().notNull(),
      stageLabel: text("stage_label").notNull(),
      segments: jsonb("segments").notNull().default([]),
    },
    (t) => [
      check("score_standards_version_check", sql`${t.version} >= 0`),
      check("score_standards_gender_check", sql`${t.gender} IN (0, 1, 2)`),
      check(
        "score_standards_stage_check",
        sql`length(btrim(${t.stageLabel})) > 0`,
      ),
      uniqueIndex("score_standards_key_active_unique")
        .on(t.sportItemCode, t.gender, t.stageLabel)
        .where(sql`${t.deletedAt} IS NULL`),
      index("score_standards_item_idx")
        .on(t.sportItemCode, t.gender)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  const scoreRecords = schema.table(
    "score_records",
    {
      ...commonColumns(),
      studentId: uuid("student_id")
        .notNull()
        .references(() => present.students.id),
      academicYearId: uuid("academic_year_id").notNull(),
      semesterId: uuid("semester_id").notNull(),
      sportItemCode: text("sport_item_code").notNull(),
      rawValue: doublePrecision("raw_value").notNull(),
      unit: text("unit").notNull(),
      score: integer("score"),
      level: text("level").$type<"excellent" | "good" | "pass" | "fail">(),
      published: boolean("published").notNull().default(false),
      recorderIdentityId: uuid("recorder_identity_id").notNull(),
      recorderName: text("recorder_name"),
    },
    (t) => [
      check("score_records_version_check", sql`${t.version} >= 0`),
      check("score_records_raw_check", sql`${t.rawValue} >= 0`),
      check(
        "score_records_score_check",
        sql`${t.score} IS NULL OR (${t.score} >= 0 AND ${t.score} <= 100)`,
      ),
      check(
        "score_records_level_check",
        sql`${t.level} IS NULL OR ${t.level} IN ('excellent','good','pass','fail')`,
      ),
      check(
        "score_records_score_level_check",
        sql`(${t.score} IS NULL AND ${t.level} IS NULL) OR (${t.score} IS NOT NULL AND ${t.level} IS NOT NULL)`,
      ),
      uniqueIndex("score_records_student_item_year_active_unique")
        .on(t.studentId, t.academicYearId, t.sportItemCode)
        .where(sql`${t.deletedAt} IS NULL`),
      index("score_records_student_year_idx")
        .on(t.studentId, t.academicYearId, t.published)
        .where(sql`${t.deletedAt} IS NULL`),
      index("score_records_year_item_idx")
        .on(t.academicYearId, t.sportItemCode, t.published)
        .where(sql`${t.deletedAt} IS NULL`),
      index("score_records_recorder_idx")
        .on(t.recorderIdentityId, t.createdAt)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  return { scoreItems, scoreStandards, scoreRecords };
}
