import { z } from "zod";
import { classSchoolParamsSchema } from "./classes.js";
import { idSchema, timestampSchema, versionSchema } from "./common.js";

/** 学年切换（每校）状态；worker 可重跑，失败保留原因供页面提示。 */
export const rolloverStatusSchema = z.enum([
  "pending",
  "running",
  "done",
  "failed",
  "undoing",
  "undone",
]);
/** 不随班升级的原因：留级在原年级重新生成学籍，休学不生成新学年学籍。 */
export const rolloverRetentionReasonSchema = z.enum(["repeat", "suspend"]);
/** 毕业去向：只办毕业，或毕业并向对口学校生成一条待确认转入。 */
export const rolloverGraduationSchema = z.enum(["graduate", "transfer"]);
/** 任课方式：教师跟班走（复制上学年任课）或全部清空。 */
export const rolloverAssignmentSchema = z.enum(["follow", "clear"]);
export const rolloverActionSchema = z.enum(["run", "undo"]);

export const rolloverParamsSchema = classSchoolParamsSchema;

export const rolloverRetentionSchema = z.strictObject({
  studentId: idSchema,
  reason: rolloverRetentionReasonSchema,
});
export const rolloverOptionsSchema = z.strictObject({
  retained: z.array(rolloverRetentionSchema).max(5000).default([]),
  graduation: rolloverGraduationSchema.default("graduate"),
  assignments: rolloverAssignmentSchema.default("follow"),
});

export const rolloverPreviewInputSchema = z.strictObject({
  academicYearId: idSchema.optional(),
  options: rolloverOptionsSchema,
});
export const rolloverRunSchema = z.strictObject({
  academicYearId: idSchema.optional(),
  options: rolloverOptionsSchema,
  version: versionSchema.optional(),
});
export const rolloverUndoSchema = z.strictObject({ version: versionSchema });

/** 预检查结果不阻断升级，只把需要先留意的事项列给页面。 */
export const rolloverCheckSchema = z.strictObject({
  unassignedStudents: z.int().nonnegative(),
  classesWithoutTeacher: z.int().nonnegative(),
  pendingTransfers: z.int().nonnegative(),
});

export const rolloverGradeSchema = z.strictObject({
  stage: z.int().min(1).max(4),
  entryYear: z.int(),
  grade: z.string().min(1),
  nextGrade: z.string().min(1),
  promoting: z.int().nonnegative(),
  graduating: z.int().nonnegative(),
});
export const rolloverRetainedSchema = z.strictObject({
  studentId: idSchema,
  name: z.string().min(1),
  className: z.string().min(1),
  reason: rolloverRetentionReasonSchema,
});
export const rolloverEmptyClassSchema = z.strictObject({
  stage: z.int().min(1).max(4),
  entryYear: z.int(),
  classNo: z.int().positive(),
  name: z.string().min(1),
});
export const rolloverTotalsSchema = z.strictObject({
  promoting: z.int().nonnegative(),
  graduating: z.int().nonnegative(),
  retained: z.int().nonnegative(),
  suspended: z.int().nonnegative(),
  assignments: z.int().nonnegative(),
  emptyClasses: z.int().nonnegative(),
});
export const rolloverPreviewSchema = z.strictObject({
  currentAcademicYearId: idSchema.nullable(),
  targetAcademicYearId: idSchema.nullable(),
  targetAcademicYearName: z.string().nullable(),
  grades: z.array(rolloverGradeSchema),
  retained: z.array(rolloverRetainedSchema),
  emptyClasses: z.array(rolloverEmptyClassSchema),
  totals: rolloverTotalsSchema,
  checks: rolloverCheckSchema,
});

export const rolloverSchema = z.strictObject({
  id: idSchema.nullable(),
  schoolId: idSchema,
  academicYearId: idSchema.nullable(),
  academicYearName: z.string().nullable(),
  status: rolloverStatusSchema,
  options: rolloverOptionsSchema,
  summary: rolloverTotalsSchema.nullable(),
  taskId: idSchema.nullable(),
  undoDeadline: timestampSchema.nullable(),
  confirmedAt: timestampSchema.nullable(),
  failureReason: z.string().nullable(),
  version: versionSchema,
  /** run 仅在可发起时出现；undo 仅在保留窗口内且未被其他数据阻塞时出现。 */
  allowedActions: z.array(rolloverActionSchema),
});
export const rolloverViewSchema = z.strictObject({
  currentAcademicYearId: idSchema.nullable(),
  currentAcademicYearName: z.string().nullable(),
  targetAcademicYearId: idSchema.nullable(),
  targetAcademicYearName: z.string().nullable(),
  rollover: rolloverSchema.nullable(),
  checks: rolloverCheckSchema,
});
/** 平台为全部学校发起切换：返回本次实际登记的学校数量。 */
export const rolloverInitiateSchema = z.strictObject({
  schools: z.int().nonnegative(),
});

export type RolloverStatus = z.infer<typeof rolloverStatusSchema>;
export type RolloverRetentionReason = z.infer<
  typeof rolloverRetentionReasonSchema
>;
export type RolloverGraduation = z.infer<typeof rolloverGraduationSchema>;
export type RolloverAssignment = z.infer<typeof rolloverAssignmentSchema>;
export type RolloverAction = z.infer<typeof rolloverActionSchema>;
export type RolloverRetention = z.infer<typeof rolloverRetentionSchema>;
export type RolloverOptions = z.infer<typeof rolloverOptionsSchema>;
export type RolloverPreviewInput = z.infer<typeof rolloverPreviewInputSchema>;
export type RolloverRun = z.infer<typeof rolloverRunSchema>;
export type RolloverUndo = z.infer<typeof rolloverUndoSchema>;
export type RolloverCheck = z.infer<typeof rolloverCheckSchema>;
export type RolloverGrade = z.infer<typeof rolloverGradeSchema>;
export type RolloverRetained = z.infer<typeof rolloverRetainedSchema>;
export type RolloverEmptyClass = z.infer<typeof rolloverEmptyClassSchema>;
export type RolloverTotals = z.infer<typeof rolloverTotalsSchema>;
export type RolloverPreview = z.infer<typeof rolloverPreviewSchema>;
export type Rollover = z.infer<typeof rolloverSchema>;
export type RolloverView = z.infer<typeof rolloverViewSchema>;
export type RolloverInitiate = z.infer<typeof rolloverInitiateSchema>;
