import type {
  NotificationCategory,
  NotificationClient,
} from "@smart-sport/contracts";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

/** 站内消息按账号收发，身份可空；消息只对当前登录客户端可见。 */
export const notifications = pgTable(
  "notifications",
  {
    ...commonColumns(),
    userId: uuid("user_id").notNull(),
    identityId: uuid("identity_id"),
    client: text("client").$type<NotificationClient>().notNull(),
    category: text("category").$type<NotificationCategory>().notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    link: text("link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    dedupeKey: text("dedupe_key"),
  },
  (t) => [
    check(
      "notifications_values_check",
      sql`${t.category} IN ('task','todo','subscription','system') AND ${t.client} IN ('admin','mobile') AND length(btrim(${t.title})) > 0 AND length(btrim(${t.content})) > 0 AND (${t.link} IS NULL OR length(btrim(${t.link})) > 0) AND (${t.dedupeKey} IS NULL OR (length(btrim(${t.dedupeKey})) > 0 AND length(${t.dedupeKey}) <= 256)) AND ${t.version} >= 0`,
    ),
    index("notifications_inbox_idx")
      .on(t.userId, t.client, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex("notifications_dedupe_active_unique")
      .on(
        t.userId,
        t.client,
        sql`coalesce(${t.identityId},'00000000-0000-0000-0000-000000000000'::uuid)`,
        t.dedupeKey,
      )
      .where(sql`${t.deletedAt} IS NULL AND ${t.dedupeKey} IS NOT NULL`),
    index("notifications_unread_idx")
      .on(t.userId, t.client)
      .where(sql`${t.deletedAt} IS NULL AND ${t.readAt} IS NULL`),
  ],
);

/** 邮件第二通道：业务事务只登记待发件，worker 才真正投递。 */
export const emailMessages = pgTable(
  "email_messages",
  {
    ...commonColumns(),
    userId: uuid("user_id").notNull(),
    identityId: uuid("identity_id"),
    toEmail: varchar("to_email", { length: 128 }).notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    dedupeKey: text("dedupe_key"),
    status: text("status")
      .$type<"queued" | "sent" | "failed">()
      .notNull()
      .default("queued"),
    attempts: integer("attempts").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    lastError: text("last_error").$type<"mail_not_configured">(),
  },
  (t) => [
    check(
      "email_messages_values_check",
      sql`length(btrim(${t.toEmail})) > 0 AND length(btrim(${t.subject})) > 0 AND length(btrim(${t.body})) > 0 AND ${t.attempts} >= 0 AND ${t.version} >= 0 AND ${t.status} IN ('queued','sent','failed') AND (${t.status}='sent')=(${t.sentAt} IS NOT NULL) AND (${t.lastError} IS NULL OR ${t.lastError}='mail_not_configured')`,
    ),
    uniqueIndex("email_messages_dedupe_active_unique")
      .on(t.userId, t.dedupeKey)
      .where(
        sql`${t.deletedAt} IS NULL AND ${t.dedupeKey} IS NOT NULL AND ${t.status} <> 'failed'`,
      ),
    index("email_messages_status_idx")
      .on(t.status, t.createdAt)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
