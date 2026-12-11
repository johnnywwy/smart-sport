import type { TransferStatus } from "@smart-sport/contracts";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";

/**
 * 转学申请：目标学校发起、原学校同意或拒绝、发起方撤回。
 * 证件号在学校库与这里都只存密文，索引另存 HMAC 哈希，平台无法反查明文。
 */
export const transferRequests = pgTable(
  "transfer_requests",
  {
    ...commonColumns(),
    no: text("no").notNull(),
    idHash: varchar("id_hash", { length: 64 }).notNull(),
    fromSchoolId: uuid("from_school_id").notNull(),
    toSchoolId: uuid("to_school_id").notNull(),
    studentName: text("student_name").notNull(),
    idType: text("id_type").notNull(),
    idCardEnc: text("id_card_enc").notNull(),
    gender: smallint("gender").notNull(),
    birthday: timestamp("birthday", { withTimezone: true }).notNull(),
    classId: uuid("class_id").notNull(),
    studentNo: text("student_no").notNull(),
    status: text("status").$type<TransferStatus>().notNull().default("pending"),
    todoId: uuid("todo_id"),
    requesterIdentityId: uuid("requester_identity_id").notNull(),
    decidedBy: uuid("decided_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    comment: text("comment"),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "transfer_requests_values_check",
      sql`${t.version} >= 0 AND ${t.fromSchoolId} <> ${t.toSchoolId} AND ${t.idHash} ~ '^[0-9a-f]{64}$' AND ${t.gender} IN (1,2) AND ${t.status} IN ('pending','approved','rejected','cancelled','expired') AND length(btrim(${t.no})) > 0 AND length(btrim(${t.studentName})) > 0 AND length(btrim(${t.idType})) > 0 AND length(${t.idCardEnc}) > 0 AND length(btrim(${t.studentNo})) > 0 AND (${t.status} <> 'rejected' OR length(btrim(coalesce(${t.comment},''))) > 0) AND (${t.comment} IS NULL OR length(btrim(${t.comment})) > 0)`,
    ),
    check(
      "transfer_requests_lifecycle_check",
      sql`(${t.status} IN ('approved','rejected','cancelled')) = (${t.decidedAt} IS NOT NULL) AND (${t.status} IN ('approved','rejected','cancelled')) = (${t.decidedBy} IS NOT NULL)`,
    ),
    uniqueIndex("transfer_requests_no_active_unique")
      .on(t.no)
      .where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex("transfer_requests_pending_unique")
      .on(t.idHash, t.toSchoolId)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'pending'`),
    index("transfer_requests_from_idx")
      .on(t.fromSchoolId, t.status, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("transfer_requests_to_idx")
      .on(t.toSchoolId, t.status, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("transfer_requests_pending_age_idx")
      .on(t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'pending'`),
  ],
);
