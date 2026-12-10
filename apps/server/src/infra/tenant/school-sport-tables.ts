import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  type PgColumn,
  type PgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../../database/common-columns.js";

export function createSchoolSportTables(
  schema: PgSchema,
  present: {
    students: { id: PgColumn };
  },
) {
  const sportTasks = schema.table(
    "sport_tasks",
    {
      ...commonColumns(),
      academicYearId: uuid("academic_year_id").notNull(),
      semesterId: uuid("semester_id").notNull(),
      sportItemCode: text("sport_item_code").notNull(),
      requirementType: text("requirement_type")
        .$type<"count" | "duration">()
        .notNull(),
      requirementValue: integer("requirement_value").notNull(),
      label: text("label"),
      deadline: timestamp("deadline", { withTimezone: true }).notNull(),
      status: text("status")
        .$type<"active" | "closed">()
        .notNull()
        .default("active"),
      creatorIdentityId: uuid("creator_identity_id").notNull(),
      creatorName: text("creator_name"),
    },
    (t) => [
      check("sport_tasks_version_check", sql`${t.version} >= 0`),
      check(
        "sport_tasks_item_check",
        sql`length(btrim(${t.sportItemCode})) > 0`,
      ),
      check(
        "sport_tasks_requirement_type_check",
        sql`${t.requirementType} IN ('count','duration')`,
      ),
      check(
        "sport_tasks_requirement_value_check",
        sql`${t.requirementValue} > 0`,
      ),
      check(
        "sport_tasks_status_check",
        sql`${t.status} IN ('active','closed')`,
      ),
      index("sport_tasks_creator_idx")
        .on(t.creatorIdentityId, t.createdAt)
        .where(sql`${t.deletedAt} IS NULL`),
      index("sport_tasks_year_semester_idx")
        .on(t.academicYearId, t.semesterId)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  const sportTaskDeliveries = schema.table(
    "sport_task_deliveries",
    {
      ...commonColumns(),
      taskId: uuid("task_id")
        .notNull()
        .references(() => sportTasks.id),
      classKind: text("class_kind").$type<"admin" | "teaching">().notNull(),
      classId: uuid("class_id").notNull(),
      expectedCount: integer("expected_count").notNull().default(0),
    },
    (t) => [
      check("sport_task_deliveries_version_check", sql`${t.version} >= 0`),
      check(
        "sport_task_deliveries_class_kind_check",
        sql`${t.classKind} IN ('admin','teaching')`,
      ),
      check(
        "sport_task_deliveries_expected_check",
        sql`${t.expectedCount} >= 0`,
      ),
      uniqueIndex("sport_task_deliveries_task_class_active_unique")
        .on(t.taskId, t.classKind, t.classId)
        .where(sql`${t.deletedAt} IS NULL`),
      index("sport_task_deliveries_class_idx")
        .on(t.classKind, t.classId)
        .where(sql`${t.deletedAt} IS NULL`),
      index("sport_task_deliveries_task_idx")
        .on(t.taskId)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  const sportSubmissions = schema.table(
    "sport_submissions",
    {
      ...commonColumns(),
      taskId: uuid("task_id")
        .notNull()
        .references(() => sportTasks.id),
      deliveryId: uuid("delivery_id")
        .notNull()
        .references(() => sportTaskDeliveries.id),
      studentId: uuid("student_id")
        .notNull()
        .references(() => present.students.id),
      value: integer("value").notNull(),
      idempotencyKey: text("idempotency_key").notNull(),
      submittedAt: timestamp("submitted_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (t) => [
      check("sport_submissions_version_check", sql`${t.version} >= 0`),
      check("sport_submissions_value_check", sql`${t.value} > 0`),
      check(
        "sport_submissions_idempotency_check",
        sql`length(btrim(${t.idempotencyKey})) > 0`,
      ),
      uniqueIndex("sport_submissions_student_key_active_unique")
        .on(t.studentId, t.idempotencyKey)
        .where(sql`${t.deletedAt} IS NULL`),
      index("sport_submissions_task_student_idx")
        .on(t.taskId, t.studentId, t.submittedAt)
        .where(sql`${t.deletedAt} IS NULL`),
      index("sport_submissions_student_time_idx")
        .on(t.studentId, t.submittedAt)
        .where(sql`${t.deletedAt} IS NULL`),
      index("sport_submissions_delivery_idx")
        .on(t.deliveryId)
        .where(sql`${t.deletedAt} IS NULL`),
    ],
  );

  return { sportTasks, sportTaskDeliveries, sportSubmissions };
}
