import { z } from "zod";
import {
  classCalendarQuerySchema,
  classSchoolParamsSchema,
} from "./classes.js";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

const statusSchema = z.enum([
  "studying",
  "transferred_out",
  "graduated",
  "suspended",
]);
const idTypeSchema = z.string().trim().min(1).max(64);
const studentNoSchema = z.string().trim().min(1).max(64);
const studentNameSchema = z.string().trim().min(1).max(64);
const idNoSchema = z.string().trim().min(1).max(64);
const genderSchema = z.union([z.literal(1), z.literal(2)]);

export const studentStatusSchema = statusSchema;
export const studentParamsSchema = classSchoolParamsSchema.extend({
  id: idSchema,
});
export const studentDocumentTypeOptionSchema = z.strictObject({
  value: idTypeSchema,
  label: z.string().min(1),
});
export const studentCapabilitiesSchema = z.strictObject({
  canCreate: z.boolean(),
  canImport: z.boolean(),
  canViewSensitive: z.boolean(),
  /** 是否可批量生成学生登录账号或重置学生密码（school:student:reset-password）。 */
  canResetPassword: z.boolean(),
  documentTypes: z.array(studentDocumentTypeOptionSchema),
});
export const studentListQuerySchema = classCalendarQuerySchema.extend({
  ...paginationQuerySchema.shape,
  classId: idSchema.optional(),
  teachingClassId: idSchema.optional(),
  status: statusSchema.optional(),
  keyword: z.string().trim().max(100).optional(),
  deleted: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});
export const studentSchema = z.strictObject({
  id: idSchema,
  studentNo: z.string().min(1),
  name: z.string().min(1),
  gender: genderSchema,
  birthday: z.string().datetime(),
  idType: idTypeSchema,
  maskedIdNo: z.string().min(1),
  classId: idSchema,
  className: z.string().min(1),
  teachingClasses: z.array(z.string().min(1)),
  status: statusSchema,
  version: versionSchema,
  deletedAt: timestampSchema.nullable().optional(),
  allowedActions: z.array(z.enum(["update", "delete", "restore"])),
});
export const studentListSchema = paginatedSchema(studentSchema);
export const createStudentSchema = z.strictObject({
  studentNo: studentNoSchema,
  name: studentNameSchema,
  gender: genderSchema,
  birthday: z.string().datetime(),
  idType: idTypeSchema,
  idNo: idNoSchema,
  classId: idSchema,
});
export const updateStudentSchema = z
  .strictObject({
    version: versionSchema,
    studentNo: studentNoSchema.optional(),
    name: studentNameSchema.optional(),
    gender: genderSchema.optional(),
    birthday: z.string().datetime().optional(),
    idType: idTypeSchema.optional(),
    idNo: idNoSchema.optional(),
    classId: idSchema.optional(),
    status: statusSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if ((value.idType === undefined) !== (value.idNo === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [value.idType === undefined ? "idType" : "idNo"],
        message: "修改证件信息时需同时填写证件类型与证件号",
      });
    }
    if (
      value.studentNo === undefined &&
      value.name === undefined &&
      value.gender === undefined &&
      value.birthday === undefined &&
      value.idType === undefined &&
      value.idNo === undefined &&
      value.classId === undefined &&
      value.status === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "至少需要修改一项学生信息",
      });
    }
  });
export const deleteStudentSchema = z.strictObject({
  version: versionSchema,
});
export const restoreStudentSchema = z.strictObject({
  version: versionSchema,
});
/**
 * 学生登录账号批量生成与单人重置（T-207）。
 * 批量生成只处理当前学年范围内在读且尚无账号的学生：系统生成账号名
 * （stu_ 前缀，不拿学号当用户名），写入 users、student 身份、登录映射并
 * 回填学生索引，初始密码生产随机、非生产 123456 且强制首次改密；
 * 明文初始密码按学生逐人返回供学校线下发放，不写入审计。
 */
export const generateStudentAccountsSchema = z.strictObject({
  classId: idSchema.optional(),
});
export type GenerateStudentAccountsRequest = z.infer<
  typeof generateStudentAccountsSchema
>;
export const generatedStudentAccountSchema = z.strictObject({
  studentId: idSchema,
  studentNo: studentNoSchema,
  name: studentNameSchema,
  username: z.string().min(1).max(64),
  initialPassword: z.string().min(1),
});
export const generateStudentAccountsResultSchema = z.strictObject({
  generated: z.array(generatedStudentAccountSchema),
  /** 本校范围内存量未生成数（含范围外不可见学生仅为总数提示，不含明文）。 */
  pendingCount: z.int().nonnegative(),
});
export type GeneratedStudentAccount = z.infer<
  typeof generatedStudentAccountSchema
>;
export type GenerateStudentAccountsResult = z.infer<
  typeof generateStudentAccountsResultSchema
>;
export const resetStudentPasswordSchema = z.strictObject({
  version: versionSchema,
});
export type ResetStudentPasswordRequest = z.infer<
  typeof resetStudentPasswordSchema
>;
export const resetStudentPasswordResultSchema = z.strictObject({
  studentId: idSchema,
  username: z.string().min(1).max(64),
  initialPassword: z.string().min(1),
});
export type ResetStudentPasswordResult = z.infer<
  typeof resetStudentPasswordResultSchema
>;
export const studentMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});
export const studentSensitiveSchema = z.strictObject({
  id: idSchema,
  idType: idTypeSchema,
  idNo: z.string().min(1),
});
export type StudentStatus = z.infer<typeof studentStatusSchema>;
export type StudentCapabilities = z.infer<typeof studentCapabilitiesSchema>;
export type StudentListQuery = z.infer<typeof studentListQuerySchema>;
export type Student = z.infer<typeof studentSchema>;
export type CreateStudent = z.infer<typeof createStudentSchema>;
export type UpdateStudent = z.infer<typeof updateStudentSchema>;
export type DeleteStudent = z.infer<typeof deleteStudentSchema>;
export type RestoreStudent = z.infer<typeof restoreStudentSchema>;
export type StudentMutationResult = z.infer<typeof studentMutationResultSchema>;
export type StudentSensitive = z.infer<typeof studentSensitiveSchema>;
export const studentExample: Student = {
  id: "01900000-0000-7000-8000-000000000001",
  studentNo: "20260101",
  name: "张小明",
  gender: 1,
  birthday: "2012-05-10T00:00:00.000Z",
  idType: "resident_id",
  maskedIdNo: "330***********123X",
  classId: "01900000-0000-7000-8000-000000000002",
  className: "初三(1)班",
  teachingClasses: ["篮球选项班"],
  status: "studying",
  version: 0,
  allowedActions: ["update", "delete"],
};
