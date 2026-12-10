import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

const queryInteger = z.union([
  z.string().regex(/^\d+$/).transform(Number),
  z.int(),
]);
export const classSchoolParamsSchema = z.strictObject({ schoolId: idSchema });
export const classParamsSchema = classSchoolParamsSchema.extend({
  id: idSchema,
});
/** 显式传入所选学年学期，服务端验证二者归属，不隐式使用当前日历。 */
export const classCalendarQuerySchema = z.strictObject({
  academicYearId: idSchema,
  semesterId: idSchema,
});
export const classListQuerySchema = classCalendarQuerySchema
  .extend({
    ...paginationQuerySchema.shape,
    stage: queryInteger.pipe(z.int().min(1).max(4)).optional(),
    deleted: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    grade: queryInteger
      .pipe(
        z
          .int()
          .refine(
            (value) =>
              [
                11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 31, 32, 33, 41, 42, 43,
                44, 45,
              ].includes(value),
            "年级无效",
          ),
      )
      .optional(),
    keyword: z.string().trim().max(100).optional(),
  })
  .refine(
    (value) =>
      value.stage === undefined ||
      value.grade === undefined ||
      Math.floor(value.grade / 10) === value.stage,
    { path: ["grade"], message: "年级与学段不匹配" },
  );
export const administrativeClassSchema = z.strictObject({
  id: idSchema,
  stage: z.int().min(1).max(4),
  entryYear: z.int().min(1).max(9998),
  classNo: z.int().positive(),
  name: z.string().nullable(),
  displayName: z.string().min(1),
  gradeCode: z.int().nullable(),
  gradeName: z.string().min(1),
  gradeStatus: z.enum(["enrolled", "not-enrolled", "graduated"]),
  college: z.strictObject({ id: idSchema, name: z.string() }).nullable(),
  major: z.strictObject({ id: idSchema, name: z.string() }).nullable(),
  status: z.union([z.literal(0), z.literal(1)]),
  studentCount: z.int().nonnegative(),
  teachers: z.array(
    z.strictObject({
      id: idSchema,
      name: z.string(),
      subject: z.string(),
      isHead: z.boolean(),
    }),
  ),
  version: versionSchema,
  deletedAt: timestampSchema.nullable().optional(),
  allowedActions: z.array(z.enum(["update", "delete", "restore"])),
});
export const administrativeClassListSchema = paginatedSchema(
  administrativeClassSchema,
);
export type ClassCalendarQuery = z.infer<typeof classCalendarQuerySchema>;
export type ClassListQuery = z.infer<typeof classListQuerySchema>;
export type AdministrativeClass = z.infer<typeof administrativeClassSchema>;
