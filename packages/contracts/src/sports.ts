import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

/**
 * 运动任务契约（T-220，spec 18）。教师按任教班级布置、学生打卡提交、
 * 家长只读已绑定孩子的今日情况。项目字典先用内置编码，后续由字典扩展。
 */

/** 运动项目编码：小写字母开头，后接小写字母、数字或连字符。 */
export const sportItemCodeSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9-]*$/, "项目编码不合法")
  .max(64);

export const sportRequirementTypeSchema = z.enum(["count", "duration"]);
export type SportRequirementType = z.infer<typeof sportRequirementTypeSchema>;

export const sportTaskStatusSchema = z.enum(["active", "closed"]);
export type SportTaskStatus = z.infer<typeof sportTaskStatusSchema>;

export const sportItemSchema = z.strictObject({
  code: sportItemCodeSchema,
  name: z.string().min(1).max(64),
  unit: z.string().min(1).max(16),
});
export type SportItem = z.infer<typeof sportItemSchema>;

export const sportItemsSchema = z.array(sportItemSchema);

export const sportTaskTargetSchema = z.strictObject({
  classKind: z.enum(["admin", "teaching"]),
  classId: idSchema,
});
export type SportTaskTarget = z.infer<typeof sportTaskTargetSchema>;

export const createSportTaskSchema = z
  .strictObject({
    academicYearId: idSchema,
    semesterId: idSchema,
    sportItemCode: sportItemCodeSchema,
    requirementType: sportRequirementTypeSchema,
    requirementValue: z.int().positive().max(1_000_000),
    /** 展示文案（如“每天100个”）；统计以结构化值为准，最长 128 字。 */
    label: z.string().trim().min(1).max(128).optional(),
    deadline: timestampSchema,
    targets: z
      .array(sportTaskTargetSchema)
      .min(1, "至少选择一个班级")
      .max(100, "一次最多下发 100 个班级")
      .refine(
        (targets) => {
          const keys = targets.map(
            (t) => `${t.classKind}:${t.classId.toLowerCase()}`,
          );
          return new Set(keys).size === keys.length;
        },
        { message: "目标班级不能重复" },
      ),
  })
  .refine((input) => input.deadline > new Date().toISOString(), {
    message: "截止时间必须晚于当前时间",
    path: ["deadline"],
  });
export type CreateSportTask = z.infer<typeof createSportTaskSchema>;

export const sportTaskSchoolParamsSchema = z.strictObject({
  schoolId: idSchema,
});
export const sportTaskParamsSchema = sportTaskSchoolParamsSchema.extend({
  id: idSchema,
});
export const sportDeliveryParamsSchema = sportTaskSchoolParamsSchema.extend({
  deliveryId: idSchema,
});

export const updateSportTaskSchema = z
  .strictObject({
    version: versionSchema,
    requirementValue: z.int().positive().max(1_000_000).optional(),
    label: z.string().trim().min(1).max(128).optional(),
    deadline: timestampSchema.optional(),
    status: sportTaskStatusSchema.optional(),
  })
  .refine(
    (input) =>
      input.requirementValue !== undefined ||
      input.label !== undefined ||
      input.deadline !== undefined ||
      input.status !== undefined,
    "请至少修改一个字段",
  );
export type UpdateSportTask = z.infer<typeof updateSportTaskSchema>;

export const deleteSportTaskSchema = z.strictObject({
  version: versionSchema,
});
export type DeleteSportTask = z.infer<typeof deleteSportTaskSchema>;

export const sportTaskDeliverySchema = z.strictObject({
  id: idSchema,
  classKind: z.enum(["admin", "teaching"]),
  classId: idSchema,
  className: z.string().min(1),
  /** 下发时锁定的应交人数快照；后续转入学生按实时班级名单判定归属，见 T-221。 */
  expectedCount: z.int().nonnegative(),
  submittedCount: z.int().nonnegative(),
  completedCount: z.int().nonnegative(),
});
export type SportTaskDelivery = z.infer<typeof sportTaskDeliverySchema>;

const sportTaskBaseSchema = z.strictObject({
  id: idSchema,
  academicYearId: idSchema,
  semesterId: idSchema,
  sportItemCode: z.string().min(1),
  sportItemName: z.string().min(1),
  requirementType: sportRequirementTypeSchema,
  requirementValue: z.int().positive(),
  label: z.string().nullable(),
  deadline: timestampSchema,
  status: sportTaskStatusSchema,
  createdBy: z.strictObject({
    identityId: idSchema,
    name: z.string().nullable(),
  }),
  createdAt: timestampSchema,
  version: versionSchema,
  deliveries: z.array(sportTaskDeliverySchema),
});

export const sportTaskSchema = sportTaskBaseSchema;
export type SportTask = z.infer<typeof sportTaskSchema>;

export const sportTaskListItemSchema = sportTaskBaseSchema.extend({
  allowedActions: z.array(z.enum(["update", "delete"])),
});
export type SportTaskListItem = z.infer<typeof sportTaskListItemSchema>;

export const sportTaskListSchema = paginatedSchema(sportTaskListItemSchema);
export type SportTaskList = z.infer<typeof sportTaskListSchema>;

export const sportTaskListQuerySchema = z
  .strictObject({
    ...paginationQuerySchema.shape,
    keyword: z.string().trim().max(100).optional(),
    status: sportTaskStatusSchema.optional(),
  })
  .and(
    z.strictObject({
      academicYearId: idSchema.optional(),
      semesterId: idSchema.optional(),
    }),
  );
export type SportTaskListQuery = z.infer<typeof sportTaskListQuerySchema>;

export const createSportTaskResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  deliveries: z.array(sportTaskDeliverySchema),
});
export type CreateSportTaskResult = z.infer<typeof createSportTaskResultSchema>;

export const updateSportTaskResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});
export type UpdateSportTaskResult = z.infer<typeof updateSportTaskResultSchema>;

/** 教师可布置班级选项：仅本人任教的行政班与教学班。 */
export const sportTaskClassOptionSchema = z.strictObject({
  classKind: z.enum(["admin", "teaching"]),
  classId: idSchema,
  className: z.string().min(1),
  studentCount: z.int().nonnegative(),
});
export type SportTaskClassOption = z.infer<typeof sportTaskClassOptionSchema>;
export const sportTaskClassOptionsSchema = z.array(sportTaskClassOptionSchema);

/** 学生今日任务：已下发到本人班级的进行中任务与本人今日完成情况。 */
export const studentTodayTaskItemSchema = z.strictObject({
  deliveryId: idSchema,
  taskId: idSchema,
  sportItemCode: z.string().min(1),
  sportItemName: z.string().min(1),
  requirementType: sportRequirementTypeSchema,
  requirementValue: z.int().positive(),
  label: z.string().nullable(),
  deadline: timestampSchema,
  classKind: z.enum(["admin", "teaching"]),
  className: z.string().min(1),
  /** 本人对该下发单的累计提交值；多次打卡累加。 */
  submittedValue: z.int().nonnegative(),
  /** 是否已达到要求值。 */
  completed: z.boolean(),
  canSubmit: z.boolean(),
});
export type StudentTodayTaskItem = z.infer<typeof studentTodayTaskItemSchema>;

export const studentTodayTasksSchema = z.strictObject({
  items: z.array(studentTodayTaskItemSchema),
  /** 本周（周一至周日，按上海时区）有任意提交的天数。 */
  weekSportDays: z.int().min(0).max(7),
});
export type StudentTodayTasks = z.infer<typeof studentTodayTasksSchema>;

/** 家长今日情况：按已绑定孩子解析，家长只读、不可代提交。 */
export const guardianTodayItemSchema = z.strictObject({
  deliveryId: idSchema,
  taskId: idSchema,
  sportItemCode: z.string().min(1),
  sportItemName: z.string().min(1),
  requirementType: sportRequirementTypeSchema,
  requirementValue: z.int().positive(),
  label: z.string().nullable(),
  deadline: timestampSchema,
  className: z.string().min(1),
  submittedValue: z.int().nonnegative(),
  completed: z.boolean(),
});
export type GuardianTodayItem = z.infer<typeof guardianTodayItemSchema>;

export const guardianTodaySchema = z.strictObject({
  studentIndexId: idSchema,
  studentName: z.string().min(1),
  items: z.array(guardianTodayItemSchema),
  weekSportDays: z.int().min(0).max(7),
});
export type GuardianToday = z.infer<typeof guardianTodaySchema>;

export const guardianTodayQuerySchema = z.strictObject({
  studentIndexId: idSchema,
});

export const submitSportRecordSchema = z.strictObject({
  /** 本次提交值（次数或秒数），正整数；累计口径由服务端累加。 */
  value: z.int().positive().max(1_000_000),
  /** 幂等键可由请求头传入；此处兼容客户端直传，服务端优先取请求头。 */
  idempotencyKey: z.string().min(8).max(128).optional(),
});
export type SubmitSportRecord = z.infer<typeof submitSportRecordSchema>;

export const sportSubmissionItemSchema = z.strictObject({
  id: idSchema,
  taskId: idSchema,
  deliveryId: idSchema,
  sportItemCode: z.string().min(1),
  sportItemName: z.string().min(1),
  requirementType: sportRequirementTypeSchema,
  requirementValue: z.int().positive(),
  value: z.int().positive(),
  submittedAt: timestampSchema,
  className: z.string().min(1),
});
export type SportSubmissionItem = z.infer<typeof sportSubmissionItemSchema>;

export const sportSubmissionListSchema = paginatedSchema(
  sportSubmissionItemSchema,
);

export const sportSubmissionQuerySchema = paginationQuerySchema;
export type SportSubmissionQuery = z.infer<typeof sportSubmissionQuerySchema>;

export const submitSportRecordResultSchema = z.strictObject({
  id: idSchema,
  /** 本人对该下发单的累计值（重复幂等键返回同一条记录与累计）。 */
  cumulativeValue: z.int().nonnegative(),
  completed: z.boolean(),
});
export type SubmitSportRecordResult = z.infer<
  typeof submitSportRecordResultSchema
>;

export const weekSportDaysSchema = z.strictObject({
  weekSportDays: z.int().min(0).max(7),
});
export type WeekSportDays = z.infer<typeof weekSportDaysSchema>;

/** 任务详情内的学生提交明细（教师查看本人布置任务时）。 */
export const sportTaskStudentProgressSchema = z.strictObject({
  studentId: idSchema,
  studentNo: z.string().min(1),
  name: z.string().min(1),
  deliveryId: idSchema,
  className: z.string().min(1),
  submittedValue: z.int().nonnegative(),
  completed: z.boolean(),
  lastSubmittedAt: timestampSchema.nullable(),
});
export type SportTaskStudentProgress = z.infer<
  typeof sportTaskStudentProgressSchema
>;

export const sportTaskDetailSchema = sportTaskBaseSchema.extend({
  students: z.array(sportTaskStudentProgressSchema),
});
export type SportTaskDetail = z.infer<typeof sportTaskDetailSchema>;

export const sportTaskExample: SportTask = {
  id: "01900000-0000-7000-8000-000000000021",
  academicYearId: "01900000-0000-7000-8000-000000000004",
  semesterId: "01900000-0000-7000-8000-000000000005",
  sportItemCode: "rope-skipping",
  sportItemName: "跳绳",
  requirementType: "count",
  requirementValue: 100,
  label: "每天 100 个",
  deadline: "2026-12-20T15:59:59.000Z",
  status: "active",
  createdBy: {
    identityId: "01900000-0000-7000-8000-000000000022",
    name: "示例体育教师",
  },
  createdAt: "2026-12-11T02:00:00.000Z",
  version: 0,
  deliveries: [
    {
      id: "01900000-0000-7000-8000-000000000023",
      classKind: "admin",
      classId: "01900000-0000-7000-8000-000000000024",
      className: "三年级 2 班",
      expectedCount: 42,
      submittedCount: 40,
      completedCount: 38,
    },
  ],
};
