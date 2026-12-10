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

const statusSchema = z.union([z.literal(0), z.literal(1)]);
const nameSchema = z.string().trim().min(1).max(64);
const sportItemCodeSchema = z.string().trim().min(1).max(64).nullable();

export const teachingClassParamsSchema = classSchoolParamsSchema.extend({
  id: idSchema,
});

export const teachingClassListQuerySchema = classCalendarQuerySchema.extend({
  ...paginationQuerySchema.shape,
  keyword: z.string().trim().max(100).optional(),
  deleted: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  status: z.preprocess((value) => {
    if (value === undefined || value === "") return undefined;
    if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
    return value;
  }, statusSchema.optional()),
});

export const teachingClassSchema = z.strictObject({
  id: idSchema,
  academicYearId: idSchema,
  semesterId: idSchema,
  name: z.string().min(1),
  sportItemCode: z.string().nullable(),
  status: statusSchema,
  studentCount: z.number().int().nonnegative(),
  teachers: z.array(
    z.strictObject({
      id: idSchema,
      name: z.string().min(1),
    }),
  ),
  version: versionSchema,
  deletedAt: timestampSchema.nullable().optional(),
  allowedActions: z.array(z.enum(["update", "delete", "restore"])),
});

export const teachingClassListSchema = paginatedSchema(teachingClassSchema);

export const teachingClassCapabilitiesSchema = z.strictObject({
  canCreate: z.boolean(),
});

export const createTeachingClassSchema = z.strictObject({
  name: nameSchema,
  sportItemCode: sportItemCodeSchema.default(null),
  status: statusSchema.default(1),
});

export const updateTeachingClassSchema = z
  .strictObject({
    version: versionSchema,
    name: nameSchema.optional(),
    sportItemCode: sportItemCodeSchema.optional(),
    status: statusSchema.optional(),
  })
  .refine(
    (input) =>
      input.name !== undefined ||
      input.sportItemCode !== undefined ||
      input.status !== undefined,
    "请至少修改一个字段",
  );

export const deleteTeachingClassSchema = z.strictObject({
  version: versionSchema,
});

export const restoreTeachingClassSchema = z.strictObject({
  version: versionSchema,
});

export const teachingClassMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});

export const teachingClassStudentSchema = z.strictObject({
  id: idSchema,
  studentNo: z.string().min(1),
  name: z.string().min(1),
  gender: z.union([z.literal(1), z.literal(2)]),
  className: z.string().nullable(),
});

export const teachingClassStudentListSchema = z.strictObject({
  items: z.array(teachingClassStudentSchema),
  total: z.number().int().nonnegative(),
});

export const teachingClassStudentCandidateListSchema = paginatedSchema(
  teachingClassStudentSchema,
);

export const teachingClassStudentCandidateQuerySchema =
  classCalendarQuerySchema.extend({
    ...paginationQuerySchema.shape,
    keyword: z.string().trim().max(100).optional(),
  });

export const setTeachingClassStudentsSchema = z.strictObject({
  version: versionSchema,
  studentIds: z
    .array(idSchema)
    .max(500)
    .refine((ids) => {
      const normalized = ids.map((id) => id.toLowerCase());
      return new Set(normalized).size === normalized.length;
    }, "学生列表不能包含重复学生"),
});

export const setTeachingClassStudentsResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  addedCount: z.number().int().nonnegative(),
  removedCount: z.number().int().nonnegative(),
  studentCount: z.number().int().nonnegative(),
});

export type TeachingClass = z.infer<typeof teachingClassSchema>;
export type TeachingClassListQuery = z.infer<
  typeof teachingClassListQuerySchema
>;
export type CreateTeachingClass = z.infer<typeof createTeachingClassSchema>;
export type UpdateTeachingClass = z.infer<typeof updateTeachingClassSchema>;
export type DeleteTeachingClass = z.infer<typeof deleteTeachingClassSchema>;
export type RestoreTeachingClass = z.infer<typeof restoreTeachingClassSchema>;
export type TeachingClassStudent = z.infer<typeof teachingClassStudentSchema>;
export type TeachingClassStudentCandidateQuery = z.infer<
  typeof teachingClassStudentCandidateQuerySchema
>;
export type SetTeachingClassStudents = z.infer<
  typeof setTeachingClassStudentsSchema
>;

export const teachingClassExample: TeachingClass = {
  id: "01900000-0000-7000-8000-000000000010",
  academicYearId: "01900000-0000-7000-8000-000000000004",
  semesterId: "01900000-0000-7000-8000-000000000005",
  name: "初三篮球选修班",
  sportItemCode: "basketball",
  status: 1,
  studentCount: 24,
  teachers: [{ id: "01900000-0000-7000-8000-000000000001", name: "示例教师" }],
  version: 0,
  allowedActions: [],
};
