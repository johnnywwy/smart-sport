import type { ExportFeature } from "@smart-sport/contracts";
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

/** 导出请求在请求线程只做登记，真实取数与生成由 worker 消费。 */
export const exportRequests = pgTable("export_requests", {
  ...commonColumns(),
  taskId: uuid("task_id").notNull(),
  identityId: uuid("identity_id").notNull(),
  orgId: uuid("org_id").notNull(),
  schoolId: uuid("school_id").notNull(),
  feature: text("feature").$type<ExportFeature>().notNull(),
  includeSensitive: boolean("include_sensitive").notNull().default(false),
  /** 完整导出请求体，worker 重新校验后再取数，不接受请求线程内存快照。 */
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  status: text("status")
    .$type<"queued" | "running" | "done" | "failed">()
    .notNull()
    .default("queued"),
  fileId: uuid("file_id"),
  rowCount: integer("row_count").notNull().default(0),
});
