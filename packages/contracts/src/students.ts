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
