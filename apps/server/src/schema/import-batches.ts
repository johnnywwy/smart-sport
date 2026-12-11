import type {
  ImportBatchStatus,
  ImportFeature,
  ImportSkippedRow,
} from "@smart-sport/contracts";
import {
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

export const importBatches = pgTable("import_batches", {
  ...commonColumns(),
  no: text("no").notNull(),
  identityId: uuid("identity_id").notNull(),
  orgId: uuid("org_id").notNull(),
  taskId: uuid("task_id"),
  schoolId: uuid("school_id"),
  academicYearId: uuid("academic_year_id"),
  semesterId: uuid("semester_id"),
  feature: text("feature").$type<ImportFeature>().notNull(),
  fileId: uuid("file_id").notNull(),
  status: text("status").$type<ImportBatchStatus>().notNull(),
  total: integer("total").notNull().default(0),
  createdCount: integer("created_count").notNull().default(0),
  updatedCount: integer("updated_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  undoneCount: integer("undone_count").notNull().default(0),
  undoSkipped: jsonb("undo_skipped")
    .$type<ImportSkippedRow[]>()
    .notNull()
    .default([]),
  createdIds: jsonb("created_ids")
    .$type<Record<string, string[]>>()
    .notNull()
    .default({}),
  resultFileId: uuid("result_file_id"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  confirmedBy: uuid("confirmed_by"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  undoneBy: uuid("undone_by"),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
});
