import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";
import { sportItemCodeSchema } from "./sports.js";

/**
 * 成绩与体测契约（T-225，spec 19）。教师按任教班级录入原始成绩，服务端按
 * 评分标准算得分与等级；学生/家长只看已发布记录，不编造分数。
 * 项目编码复用运动字典，gender 用 1男/2女，0 表示不分性别的项目。
 */

export const scoreGenderSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
]);
export type ScoreGender = z.infer<typeof scoreGenderSchema>;

export const scoreLevelSchema = z.enum(["excellent", "good", "pass", "fail"]);
export type ScoreLevel = z.infer<typeof scoreLevelSchema>;

export const scoreLevelLabels: Record<ScoreLevel, string> = {
  excellent: "优秀",
  good: "良好",
  pass: "及格",
  fail: "不及格",
};

/** 等级由得分区间决定：>=90 优秀，>=80 良好，>=60 及格，否则不及格。 */
export function scoreLevelForScore(score: number): ScoreLevel {
  if (score >= 90) return "excellent";
  if (score >= 80) return "good";
  if (score >= 60) return "pass";
  return "fail";
}

export const scoreParamsSchema = z.strictObject({
  schoolId: idSchema,
});
export const scoreRecordParamsSchema = scoreParamsSchema.extend({
  id: idSchema,
});

/** 学校启用的体测项目（来自 sport_item 字典 + 本校启用配置）。 */
export const scoreItemSchema = z.strictObject({
  sportItemCode: sportItemCodeSchema,
  sportItemName: z.string().min(1).max(64),
  unit: z.string().min(1).max(16),
  /** 是否启用测量（学校未启用时不出现在录入页）。 */
  enabled: z.boolean(),
  sort: z.int().nonnegative(),
});
export type ScoreItem = z.infer<typeof scoreItemSchema>;
export const scoreItemsSchema = z.array(scoreItemSchema);

/** 评分标准：一个项目+性别+年级段对应一组阈值带。 */
export const scoreStandardSegmentSchema = z.strictObject({
  /** 原始成绩下限（含）；null 表示无下限。 */
  minRaw: z.number().nonnegative().nullable(),
  /** 原始成绩上限（不含）；null 表示无上限。 */
  maxRaw: z.number().nonnegative().nullable(),
  /** 该区间得分 0-100。 */
  score: z.int().min(0).max(100),
});
export type ScoreStandardSegment = z.infer<typeof scoreStandardSegmentSchema>;

export const scoreStandardSchema = z
  .strictObject({
    id: idSchema,
    sportItemCode: sportItemCodeSchema,
    gender: scoreGenderSchema,
    /** 适用年级段文案，如“小学低年级”；与学段配置对齐，本阶段只存文本。 */
    stageLabel: z.string().trim().min(1).max(64),
    segments: z.array(scoreStandardSegmentSchema).min(1).max(50),
    version: versionSchema,
  })
  .refine(
    (standard) =>
      standard.segments.every(
        (segment) =>
          segment.minRaw === null ||
          segment.maxRaw === null ||
          segment.maxRaw > segment.minRaw,
      ),
    { message: "评分区间上限必须大于下限", path: ["segments"] },
  );
export type ScoreStandard = z.infer<typeof scoreStandardSchema>;
export const scoreStandardsSchema = z.array(scoreStandardSchema);

export const createScoreStandardSchema = z
  .strictObject({
    sportItemCode: sportItemCodeSchema,
    gender: scoreGenderSchema,
    stageLabel: z.string().trim().min(1).max(64),
    segments: z.array(scoreStandardSegmentSchema).min(1).max(50),
  })
  .refine(
    (standard) =>
      standard.segments.every(
        (segment) =>
          segment.minRaw === null ||
          segment.maxRaw === null ||
          segment.maxRaw > segment.minRaw,
      ),
    { message: "评分区间上限必须大于下限", path: ["segments"] },
  );
export type CreateScoreStandard = z.infer<typeof createScoreStandardSchema>;

export const updateScoreStandardSchema = z.strictObject({
  version: versionSchema,
  sportItemCode: sportItemCodeSchema.optional(),
  gender: scoreGenderSchema.optional(),
  stageLabel: z.string().trim().min(1).max(64).optional(),
  segments: z.array(scoreStandardSegmentSchema).min(1).max(50).optional(),
});
export type UpdateScoreStandard = z.infer<typeof updateScoreStandardSchema>;

/** 一条体测记录：原始成绩由教师录入，得分/等级由服务端按标准计算。 */
const scoreRecordBaseSchema = z.strictObject({
  id: idSchema,
  studentId: idSchema,
  studentNo: z.string().min(1),
  studentName: z.string().min(1),
  className: z.string().min(1),
  academicYearId: idSchema,
  semesterId: idSchema,
  sportItemCode: sportItemCodeSchema,
  sportItemName: z.string().min(1),
  /** 原始成绩数值（次数或秒数等，单位见项目 unit）。 */
  rawValue: z.number().nonnegative(),
  unit: z.string().min(1).max(16),
  /** 服务端按当前标准计算的得分；无匹配标准时为 null。 */
  score: z.int().min(0).max(100).nullable(),
  level: scoreLevelSchema.nullable(),
  /** 是否已发布给学生/家长查看；未发布教师与管理员可见草稿。 */
  published: z.boolean(),
  createdBy: z.strictObject({
    identityId: idSchema,
    name: z.string().nullable(),
  }),
  createdAt: timestampSchema,
  version: versionSchema,
});

export const scoreRecordSchema = scoreRecordBaseSchema;
export type ScoreRecord = z.infer<typeof scoreRecordSchema>;

export const scoreRecordListItemSchema = scoreRecordBaseSchema.extend({
  allowedActions: z.array(z.enum(["update", "publish", "unpublish"])),
});
export type ScoreRecordListItem = z.infer<typeof scoreRecordListItemSchema>;

export const scoreRecordListSchema = paginatedSchema(scoreRecordListItemSchema);
export type ScoreRecordList = z.infer<typeof scoreRecordListSchema>;

export const scoreRecordListQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  keyword: z.string().trim().max(100).optional(),
  academicYearId: idSchema,
  semesterId: idSchema.optional(),
  classKind: z.enum(["admin", "teaching"]).optional(),
  classId: idSchema.optional(),
  sportItemCode: sportItemCodeSchema.optional(),
  published: z.enum(["true", "false"]).optional(),
});
export type ScoreRecordListQuery = z.infer<typeof scoreRecordListQuerySchema>;

export const createScoreRecordSchema = z.strictObject({
  studentId: idSchema,
  academicYearId: idSchema,
  semesterId: idSchema,
  sportItemCode: sportItemCodeSchema,
  /** 原始成绩数值（次数为整数语义，时长可为秒数；必须非负）。 */
  rawValue: z.number().nonnegative().max(1_000_000),
  published: z.boolean().default(false),
});
export type CreateScoreRecord = z.infer<typeof createScoreRecordSchema>;

export const updateScoreRecordSchema = z
  .strictObject({
    version: versionSchema,
    rawValue: z.number().nonnegative().max(1_000_000).optional(),
    published: z.boolean().optional(),
  })
  .refine(
    (input) => input.rawValue !== undefined || input.published !== undefined,
    "请至少修改一个字段",
  );
export type UpdateScoreRecord = z.infer<typeof updateScoreRecordSchema>;

export const publishScoreRecordSchema = z.strictObject({
  version: versionSchema,
  published: z.boolean(),
});
export type PublishScoreRecord = z.infer<typeof publishScoreRecordSchema>;

export const scoreMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  score: z.int().min(0).max(100).nullable(),
  level: scoreLevelSchema.nullable(),
  published: z.boolean(),
});
export type ScoreMutationResult = z.infer<typeof scoreMutationResultSchema>;

/** 学生本人成绩汇总：只统计已发布记录，不编造分数。 */
export const studentScoreSummarySchema = z.strictObject({
  academicYearId: idSchema,
  /** 已发布且已算分的项目数。 */
  testedCount: z.int().nonnegative(),
  /** 项目总分平均（0-100）；无已测项目时为 null。 */
  totalScore: z.number().min(0).max(100).nullable(),
  level: scoreLevelSchema.nullable(),
  items: z.array(
    z.strictObject({
      sportItemCode: sportItemCodeSchema,
      sportItemName: z.string().min(1),
      rawValue: z.number().nonnegative(),
      unit: z.string().min(1).max(16),
      score: z.int().min(0).max(100).nullable(),
      level: scoreLevelSchema.nullable(),
      recordedAt: timestampSchema,
    }),
  ),
});
export type StudentScoreSummary = z.infer<typeof studentScoreSummarySchema>;

export const studentScoreQuerySchema = z.strictObject({
  academicYearId: idSchema,
});

/** 家长看孩子成绩：按绑定关系解析，结构与学生本人一致。 */
export const guardianScoreQuerySchema = z.strictObject({
  studentIndexId: idSchema,
  academicYearId: idSchema,
});

export const guardianScoreSchema = studentScoreSummarySchema.extend({
  studentIndexId: idSchema,
  studentName: z.string().min(1),
});
export type GuardianScore = z.infer<typeof guardianScoreSchema>;
