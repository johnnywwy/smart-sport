import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

/**
 * 学校库全量导出登记：请求线程只登记任务与请求行，worker 全量取数生成
 * 压缩包后在完成事务里创建交付确认待办；销毁前据此核对已批准的交付。
 */
export const tenantExportRequests = pgTable(
  "tenant_export_requests",
  {
    ...commonColumns(),
    taskId: uuid("task_id").notNull(),
    identityId: uuid("identity_id").notNull(),
    orgId: uuid("org_id").notNull(),
    schoolId: uuid("school_id").notNull(),
    status: text("status")
      .$type<"queued" | "running" | "done" | "failed">()
      .notNull()
      .default("queued"),
    fileId: uuid("file_id"),
    rowCount: integer("row_count").notNull().default(0),
    deliveryTodoId: uuid("delivery_todo_id"),
  },
  (t) => [
    index("tenant_export_requests_task_idx")
      .on(t.taskId)
      .where(sql`${t.deletedAt} IS NULL`),
    index("tenant_export_requests_school_status_idx")
      .on(t.schoolId, t.status, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("tenant_export_requests_owner_idx")
      .on(t.identityId, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    check(
      "tenant_export_requests_values",
      sql`${t.version} >= 0 AND ${t.status} IN ('queued','running','done','failed') AND ${t.rowCount} >= 0 AND ((${t.status} = 'done' AND ${t.fileId} IS NOT NULL AND ${t.deliveryTodoId} IS NOT NULL) OR ${t.status} <> 'done')`,
    ),
  ],
);
