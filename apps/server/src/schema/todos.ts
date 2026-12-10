import type { TodoStatus, TodoType } from "@smart-sport/contracts";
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

/**
 * 待办按组织 + 所需权限分发：同组织任何具备该权限的身份都能看到并处理，
 * 一人处理后被处理人与处理时间落库，其他人刷新即看到已处理。
 */
export const todos = pgTable(
  "todos",
  {
    ...commonColumns(),
    no: text("no").notNull(),
    type: text("type").$type<TodoType>().notNull(),
    title: text("title").notNull(),
    assigneeOrgId: uuid("assignee_org_id").notNull(),
    requiredPermission: text("required_permission").notNull(),
    refType: text("ref_type").notNull(),
    refId: uuid("ref_id").notNull(),
    payload: jsonb("payload").notNull().default({}),
    status: text("status").$type<TodoStatus>().notNull().default("pending"),
    handledBy: uuid("handled_by"),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    comment: text("comment"),
  },
  (t) => [
    check(
      "todos_values_check",
      sql`${t.type} IN ('transfer_confirm','promotion_confirm','subscription_review','tenant_delivery_confirm','agent_grant_renewal') AND ${t.status} IN ('pending','approved','rejected','cancelled','expired') AND length(btrim(${t.title})) > 0 AND length(btrim(${t.requiredPermission})) > 0 AND length(btrim(${t.refType})) > 0 AND jsonb_typeof(${t.payload}) = 'object' AND ${t.version} >= 0`,
    ),
    check(
      "todos_lifecycle_check",
      sql`(${t.status} IN ('approved','rejected')) = (${t.handledAt} IS NOT NULL) AND (${t.status} IN ('approved','rejected')) = (${t.handledBy} IS NOT NULL) AND (${t.status} <> 'rejected' OR length(btrim(coalesce(${t.comment},''))) > 0) AND (${t.comment} IS NULL OR length(btrim(${t.comment})) > 0)`,
    ),
    uniqueIndex("todos_no_active_unique")
      .on(t.no)
      .where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex("todos_pending_ref_unique")
      .on(t.type, t.refType, t.refId)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'pending'`),
    index("todos_assignee_pending_idx")
      .on(t.assigneeOrgId, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'pending'`),
    index("todos_assignee_status_idx")
      .on(t.assigneeOrgId, t.status, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("todos_creator_idx")
      .on(t.createdBy, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("todos_ref_idx")
      .on(t.refType, t.refId)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
