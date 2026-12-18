import { sql } from "drizzle-orm";
import {
  boolean,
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
import { organizations } from "./organizations.js";

/**
 * T-238 平台库轻量 PK 协调表（spec 20 第 3.2 节）。
 * 只存聚合快照：校名、班级展示名、参测人数、总/人均次数。
 * 绝不存学生姓名、学号、证件、手机号等明细，跨校边界由服务端聚合水合收口。
 */
export const ropePkRooms = pgTable(
  "rope_pk_rooms",
  {
    ...commonColumns(),
    inviteCode: varchar("invite_code", { length: 6 }).notNull(),
    inviteExpiresAt: timestamp("invite_expires_at", {
      withTimezone: true,
    }).notNull(),
    hostSchoolId: uuid("host_school_id")
      .notNull()
      .references(() => organizations.id),
    hostIdentityId: uuid("host_identity_id").notNull(),
    mode: text("mode")
      .$type<"countdown_60" | "countdown_120" | "free" | "target_count">()
      .notNull()
      .default("free"),
    scoringMode: text("scoring_mode")
      .$type<"avg_jumps" | "total_jumps">()
      .notNull()
      .default("avg_jumps"),
    status: text("status")
      .$type<"waiting" | "ready" | "running" | "paused" | "finished">()
      .notNull()
      .default("waiting"),
    serverStartAt: timestamp("server_start_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [
    check("rope_pk_rooms_version_check", sql`${t.version} >= 0`),
    check(
      "rope_pk_rooms_invite_check",
      sql`${t.inviteCode} ~ '^[0-9]{6}$' AND ${t.inviteExpiresAt} > ${t.createdAt}`,
    ),
    check(
      "rope_pk_rooms_mode_check",
      sql`${t.mode} IN ('countdown_60','countdown_120','free','target_count')`,
    ),
    check(
      "rope_pk_rooms_scoring_check",
      sql`${t.scoringMode} IN ('avg_jumps','total_jumps')`,
    ),
    check(
      "rope_pk_rooms_status_check",
      sql`${t.status} IN ('waiting','ready','running','paused','finished')`,
    ),
    check(
      "rope_pk_rooms_time_check",
      sql`${t.endedAt} IS NULL OR ${t.serverStartAt} IS NULL OR ${t.endedAt} >= ${t.serverStartAt}`,
    ),
    // 未过期邀请码唯一：同一码在有效期内只能指向一个未结束房间（邀请码一次性由状态收口）
    uniqueIndex("rope_pk_rooms_invite_unique")
      .on(t.inviteCode)
      .where(
        sql`${t.deletedAt} IS NULL AND ${t.status} IN ('waiting','ready')`,
      ),
    index("rope_pk_rooms_host_idx")
      .on(t.hostSchoolId, t.createdAt)
      .where(sql`${t.deletedAt} IS NULL`),
    index("rope_pk_rooms_status_idx")
      .on(t.status, t.createdAt)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);

export const ropePkParticipants = pgTable(
  "rope_pk_participants",
  {
    ...commonColumns(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => ropePkRooms.id),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => organizations.id),
    schoolName: varchar("school_name", { length: 128 }).notNull(),
    sessionId: uuid("session_id").notNull(),
    classDisplayName: varchar("class_display_name", { length: 256 }).notNull(),
    side: text("side").$type<"red" | "blue">().notNull(),
    ready: boolean("ready").notNull().default(false),
    participantCount: integer("participant_count").notNull().default(0),
    totalJumps: integer("total_jumps").notNull().default(0),
    avgJumps: integer("avg_jumps").notNull().default(0),
    isWinner: boolean("is_winner").notNull().default(false),
  },
  (t) => [
    check("rope_pk_participants_version_check", sql`${t.version} >= 0`),
    check("rope_pk_participants_side_check", sql`${t.side} IN ('red','blue')`),
    check(
      "rope_pk_participants_counts_check",
      sql`${t.participantCount} >= 0 AND ${t.totalJumps} >= 0 AND ${t.avgJumps} >= 0 AND length(btrim(${t.schoolName})) > 0 AND length(btrim(${t.classDisplayName})) > 0`,
    ),
    uniqueIndex("rope_pk_participants_room_session_unique")
      .on(t.roomId, t.schoolId, t.sessionId)
      .where(sql`${t.deletedAt} IS NULL`),
    index("rope_pk_participants_room_idx")
      .on(t.roomId, t.createdAt)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);
