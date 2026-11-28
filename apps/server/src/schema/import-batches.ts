import type { ImportBatchStatus, ImportFeature } from "@smart-sport/contracts";
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

export const importBatches = pgTable("import_batches", {
  ...commonColumns(),
  no: text("no").notNull(),
  identityId: uuid("identity_id").notNull(),
  orgId: uuid("org_id").notNull(),
  schoolId: uuid("school_id"),
  feature: text("feature").$type<ImportFeature>().notNull(),
  fileId: uuid("file_id").notNull(),
  status: text("status").$type<ImportBatchStatus>().notNull(),
  total: integer("total").notNull().default(0),
  createdCount: integer("created_count").notNull().default(0),
  updatedCount: integer("updated_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  createdIds: jsonb("created_ids")
    .$type<Record<string, string[]>>()
    .notNull()
    .default({}),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  confirmedBy: uuid("confirmed_by"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  undoneBy: uuid("undone_by"),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
});
