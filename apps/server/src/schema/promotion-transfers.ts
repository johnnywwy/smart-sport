import type { PromotionTransferStatus } from "@smart-sport/contracts";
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
 * 毕业升学转入：原学校升级时生成 pending，目标学校确认时选班填学号建档。
 * 证件号只存密文，与转学表同一口径；与 transfer_requests 的区别是方向相反
 * 且确认前没有目标校班级与学号，所以 class_id / student_no 可空。
 * 外键不在 Drizzle 层声明（与 transfer_requests 一致），完整性由迁移与服务层校验。
 */
export const promotionTransfers = pgTable(
  "promotion_transfers",
  {
    ...commonColumns(),
    no: text("no").notNull(),
    idHash: varchar("id_hash", { length: 64 }).notNull(),
    fromSchoolId: uuid("from_school_id").notNull(),
    toSchoolId: uuid("to_school_id").notNull(),
    rolloverId: uuid("rollover_id").notNull(),
    studentId: uuid("student_id").notNull(),
    studentIndexId: uuid("student_index_id").notNull(),
    studentName: text("student_name").notNull(),
    idType: text("id_type").notNull(),
    idCardEnc: text("id_card_enc").notNull(),
    gender: smallint("gender").notNull(),
    birthday: timestamp("birthday", { withTimezone: true }).notNull(),
    status: text("status")
      .$type<PromotionTransferStatus>()
      .notNull()
      .default("pending"),
    classId: uuid("class_id"),
    studentNo: text("student_no"),
    todoId: uuid("todo_id"),
    requesterIdentityId: uuid("requester_identity_id").notNull(),
    decidedBy: uuid("decided_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    comment: text("comment"),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "promotion_transfers_values_check",
      sql`${t.version} >= 0 AND ${t.fromSchoolId} <> ${t.toSchoolId} AND ${t.idHash} ~ '^[0-9a-f]{64}$' AND ${t.gender} IN (1,2) AND ${t.status} IN ('pending','approved','rejected','cancelled','expired') AND length(btrim(${t.no})) > 0 AND length(btrim(${t.studentName})) > 0 AND length(btrim(${t.idType})) > 0 AND length(${t.idCardEnc}) > 0 AND (${t.status} <> 'rejected' OR length(btrim(coalesce(${t.comment},''))) > 0) AND (${t.comment} IS NULL OR length(btrim(${t.comment})) > 0) AND (${t.status} <> 'approved' OR (${t.classId} IS NOT NULL AND length(btrim(coalesce(${t.studentNo},''))) > 0))`,
    ),
    check(
      "promotion_transfers_lifecycle_check",
      sql`(${t.status} IN ('approved','rejected','cancelled')) = (${t.decidedAt} IS NOT NULL) AND (${t.status} IN ('approved','rejected','cancelled')) = (${t.decidedBy} IS NOT NULL)`,
    ),
    uniqueIndex("promotion_transfers_no_active_unique")
      .on(t.no)
      .where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex("promotion_transfers_pending_unique")
      .on(t.idHash, t.toSchoolId)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'pending'`),
    index("promotion_transfers_from_idx")
      .on(t.fromSchoolId, t.status, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("promotion_transfers_to_idx")
      .on(t.toSchoolId, t.status, t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("promotion_transfers_rollover_idx")
      .on(t.rolloverId, t.status)
      .where(sql`${t.deletedAt} IS NULL`),
    index("promotion_transfers_pending_age_idx")
      .on(t.createdAt, t.id)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'pending'`),
  ],
);
