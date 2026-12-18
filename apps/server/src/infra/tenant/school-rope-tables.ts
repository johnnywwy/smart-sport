import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  type PgColumn,
  type PgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../../database/common-columns.js";

/**
 * T-230 智能跳绳六张学校表（迁移 0004_create_rope.sql 的 Drizzle 对照）。
 * 字段、检查与部分唯一索引必须与迁移 SQL 一字对应，业务代码只能经
 * TenantService.forSchool() 访问同一 schema，不建指向 public 的外键。
 */
export function createSchoolRopeTables(
  schema: PgSchema,
  present: { students: { id: PgColumn } },
) {
  const ropeBoxes = schema.table(
    "rope_boxes",
    {
      ...commonColumns(),
      boxCode: text("box_code").notNull(),
      name: text("name").notNull(),
      location: text("location"),
      capacity: integer("capacity").notNull().default(0),
    },
    (t) => [
      check("rope_boxes_version_check", sql`${t.version} >= 0`),
      check("rope_boxes_code_check", sql`length(btrim(${t.boxCode})) > 0`),
      check("rope_boxes_name_check", sql`length(btrim(${t.name})) > 0`),
      check("rope_boxes_capacity_check", sql`${t.capacity} >= 0`),
      uniqueIndex("rope_boxes_code_active_unique")
        .on(t.boxCode)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  const ropeDevices = schema.table(
    "rope_devices",
    {
      ...commonColumns(),
      deviceSn: text("device_sn").notNull(),
      qrToken: text("qr_token").notNull(),
      rfidUid: text("rfid_uid"),
      deviceKind: text("device_kind")
        .$type<"hardware" | "phone_sim">()
        .notNull(),
      ownership: text("ownership")
        .$type<"school_pool" | "personal">()
        .notNull(),
      boxId: uuid("box_id").references(() => ropeBoxes.id),
      slotNo: integer("slot_no"),
      ownerStudentId: uuid("owner_student_id").references(
        () => present.students.id,
      ),
      dockStatus: text("dock_status")
        .$type<"docked" | "undocked">()
        .notNull()
        .default("undocked"),
      status: text("status")
        .$type<"idle" | "in_use" | "low_battery" | "offline" | "maintenance">()
        .notNull()
        .default("idle"),
      battery: integer("battery"),
      lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    },
    (t) => [
      check("rope_devices_version_check", sql`${t.version} >= 0`),
      check("rope_devices_sn_check", sql`length(btrim(${t.deviceSn})) > 0`),
      check("rope_devices_qr_check", sql`length(btrim(${t.qrToken})) > 0`),
      check(
        "rope_devices_kind_check",
        sql`${t.deviceKind} IN ('hardware','phone_sim')`,
      ),
      check(
        "rope_devices_ownership_check",
        sql`${t.ownership} IN ('school_pool','personal')`,
      ),
      check(
        "rope_devices_owner_check",
        sql`(${t.ownership} = 'personal' AND ${t.ownerStudentId} IS NOT NULL) OR (${t.ownership} = 'school_pool' AND ${t.ownerStudentId} IS NULL)`,
      ),
      check(
        "rope_devices_dock_check",
        sql`${t.dockStatus} IN ('docked','undocked')`,
      ),
      check(
        "rope_devices_status_check",
        sql`${t.status} IN ('idle','in_use','low_battery','offline','maintenance')`,
      ),
      check(
        "rope_devices_battery_check",
        sql`${t.battery} IS NULL OR (${t.battery} >= 0 AND ${t.battery} <= 100)`,
      ),
      check(
        "rope_devices_slot_check",
        sql`${t.slotNo} IS NULL OR ${t.slotNo} >= 1`,
      ),
      uniqueIndex("rope_devices_sn_active_unique")
        .on(t.deviceSn)
        .where(sql`${t.deletedAt} IS NULL`),
      uniqueIndex("rope_devices_qr_active_unique")
        .on(t.qrToken)
        .where(sql`${t.deletedAt} IS NULL`),
      uniqueIndex("rope_devices_rfid_active_unique")
        .on(t.rfidUid)
        .where(sql`${t.deletedAt} IS NULL AND ${t.rfidUid} IS NOT NULL`),
      index("rope_devices_box_idx")
        .on(t.boxId, t.slotNo)
        .where(sql`${t.deletedAt} IS NULL`),
      index("rope_devices_owner_idx")
        .on(t.ownerStudentId)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  const ropeSessions = schema.table(
    "rope_sessions",
    {
      ...commonColumns(),
      academicYearId: uuid("academic_year_id").notNull(),
      semesterId: uuid("semester_id").notNull(),
      sessionType: text("session_type")
        .$type<"practice" | "test" | "competition">()
        .notNull()
        .default("practice"),
      title: text("title").notNull(),
      mode: text("mode")
        .$type<"countdown_60" | "countdown_120" | "free" | "target_count">()
        .notNull()
        .default("free"),
      targetValue: integer("target_value"),
      classIds: uuid("class_ids").array().notNull().default([]),
      pkRoomId: uuid("pk_room_id"),
      competitionRule: jsonb("competition_rule").notNull().default({}),
      status: text("status")
        .$type<
          "draft" | "ready" | "running" | "paused" | "finished" | "locked"
        >()
        .notNull()
        .default("draft"),
      serverStartAt: timestamp("server_start_at", { withTimezone: true }),
      endedAt: timestamp("ended_at", { withTimezone: true }),
    },
    (t) => [
      check("rope_sessions_version_check", sql`${t.version} >= 0`),
      check("rope_sessions_title_check", sql`length(btrim(${t.title})) > 0`),
      check(
        "rope_sessions_type_check",
        sql`${t.sessionType} IN ('practice','test','competition')`,
      ),
      check(
        "rope_sessions_mode_check",
        sql`${t.mode} IN ('countdown_60','countdown_120','free','target_count')`,
      ),
      check(
        "rope_sessions_target_check",
        sql`${t.targetValue} IS NULL OR ${t.targetValue} > 0`,
      ),
      check(
        "rope_sessions_status_check",
        sql`${t.status} IN ('draft','ready','running','paused','finished','locked')`,
      ),
      check(
        "rope_sessions_time_check",
        sql`${t.endedAt} IS NULL OR ${t.serverStartAt} IS NULL OR ${t.endedAt} >= ${t.serverStartAt}`,
      ),
      index("rope_sessions_year_idx")
        .on(t.academicYearId, t.semesterId, t.status)
        .where(sql`${t.deletedAt} IS NULL`),
      index("rope_sessions_pk_idx")
        .on(t.pkRoomId)
        .where(sql`${t.deletedAt} IS NULL AND ${t.pkRoomId} IS NOT NULL`),
    ],
  );

  const ropeSessionAttendances = schema.table(
    "rope_session_attendances",
    {
      ...commonColumns(),
      sessionId: uuid("session_id")
        .notNull()
        .references(() => ropeSessions.id),
      studentId: uuid("student_id")
        .notNull()
        .references(() => present.students.id),
      status: text("status")
        .$type<"present" | "late" | "leave" | "absent">()
        .notNull()
        .default("present"),
      method: text("method")
        .$type<"photo_face" | "manual">()
        .notNull()
        .default("manual"),
      photoFileId: uuid("photo_file_id"),
      confirmedBy: uuid("confirmed_by"),
    },
    (t) => [
      check("rope_session_attendances_version_check", sql`${t.version} >= 0`),
      check(
        "rope_session_attendances_status_check",
        sql`${t.status} IN ('present','late','leave','absent')`,
      ),
      check(
        "rope_session_attendances_method_check",
        sql`${t.method} IN ('photo_face','manual')`,
      ),
      uniqueIndex("rope_attendances_session_student_active_unique")
        .on(t.sessionId, t.studentId)
        .where(sql`${t.deletedAt} IS NULL`),
      index("rope_attendances_student_idx")
        .on(t.studentId, t.createdAt)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  const ropeDeviceLeases = schema.table(
    "rope_device_leases",
    {
      ...commonColumns(),
      deviceId: uuid("device_id")
        .notNull()
        .references(() => ropeDevices.id),
      studentId: uuid("student_id")
        .notNull()
        .references(() => present.students.id),
      sessionId: uuid("session_id").references(() => ropeSessions.id),
      bindMethod: text("bind_method")
        .$type<
          "face_rfid" | "face_qr" | "manual_qr" | "auto_order" | "phone_sim"
        >()
        .notNull(),
      boundAt: timestamp("bound_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
      expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
      releasedAt: timestamp("released_at", { withTimezone: true }),
      releaseReason: text("release_reason").$type<
        "session_ended" | "docked_in_box" | "timeout" | "reassigned" | "manual"
      >(),
    },
    (t) => [
      check("rope_device_leases_version_check", sql`${t.version} >= 0`),
      check(
        "rope_device_leases_method_check",
        sql`${t.bindMethod} IN ('face_rfid','face_qr','manual_qr','auto_order','phone_sim')`,
      ),
      check(
        "rope_device_leases_reason_check",
        sql`${t.releaseReason} IS NULL OR ${t.releaseReason} IN ('session_ended','docked_in_box','timeout','reassigned','manual')`,
      ),
      check(
        "rope_device_leases_released_check",
        sql`(${t.releasedAt} IS NULL AND ${t.releaseReason} IS NULL) OR (${t.releasedAt} IS NOT NULL AND ${t.releaseReason} IS NOT NULL)`,
      ),
      check(
        "rope_device_leases_expire_check",
        sql`${t.expiresAt} > ${t.boundAt}`,
      ),
      uniqueIndex("rope_leases_device_active_unique")
        .on(t.deviceId)
        .where(sql`${t.deletedAt} IS NULL AND ${t.releasedAt} IS NULL`),
      uniqueIndex("rope_leases_session_student_active_unique")
        .on(t.sessionId, t.studentId)
        .where(
          sql`${t.deletedAt} IS NULL AND ${t.releasedAt} IS NULL AND ${t.sessionId} IS NOT NULL`,
        ),
      index("rope_leases_student_idx")
        .on(t.studentId, t.boundAt)
        .where(sql`${t.deletedAt} IS NULL`),
      index("rope_leases_expiry_idx")
        .on(t.expiresAt)
        .where(sql`${t.deletedAt} IS NULL AND ${t.releasedAt} IS NULL`),
    ],
  );

  const ropeSessionRecords = schema.table(
    "rope_session_records",
    {
      ...commonColumns(),
      sessionId: uuid("session_id")
        .notNull()
        .references(() => ropeSessions.id),
      studentId: uuid("student_id")
        .notNull()
        .references(() => present.students.id),
      deviceId: uuid("device_id").references(() => ropeDevices.id),
      jumps: integer("jumps").notNull().default(0),
      trips: integer("trips").notNull().default(0),
      durationSec: integer("duration_sec").notNull().default(0),
      rpmAvg: integer("rpm_avg"),
      rpmPeak: integer("rpm_peak"),
      rank: integer("rank"),
      syncedScoreId: uuid("synced_score_id"),
      syncedSubmissionId: uuid("synced_submission_id"),
    },
    (t) => [
      check("rope_session_records_version_check", sql`${t.version} >= 0`),
      check("rope_session_records_jumps_check", sql`${t.jumps} >= 0`),
      check("rope_session_records_trips_check", sql`${t.trips} >= 0`),
      check("rope_session_records_duration_check", sql`${t.durationSec} >= 0`),
      check(
        "rope_session_records_rank_check",
        sql`${t.rank} IS NULL OR ${t.rank} >= 1`,
      ),
      uniqueIndex("rope_records_session_student_active_unique")
        .on(t.sessionId, t.studentId)
        .where(sql`${t.deletedAt} IS NULL`),
      index("rope_records_student_idx")
        .on(t.studentId, t.createdAt)
        .where(sql`${t.deletedAt} IS NULL`),
      index("rope_records_session_idx")
        .on(t.sessionId, t.jumps)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  return {
    ropeBoxes,
    ropeDevices,
    ropeSessions,
    ropeSessionAttendances,
    ropeDeviceLeases,
    ropeSessionRecords,
  };
}
