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

export const teacherParamsSchema = classSchoolParamsSchema.extend({
  id: idSchema,
});
export const teacherListQuerySchema = classCalendarQuerySchema.extend({
  ...paginationQuerySchema.shape,
  keyword: z.string().trim().max(100).optional(),
  deleted: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});
export const teacherSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1),
  gender: z.union([z.literal(1), z.literal(2)]),
  phone: z
    .string()
    .regex(/^\d{3}\*{4}\d{4}$/)
    .nullable(),
  version: versionSchema,
  deletedAt: timestampSchema.nullable().optional(),
  allowedActions: z.array(z.enum(["update", "delete", "restore"])),
});
export const teacherListSchema = paginatedSchema(teacherSchema);
export const assignmentListQuerySchema = classCalendarQuerySchema.extend({
  ...paginationQuerySchema.shape,
  teacherId: idSchema.optional(),
  classKind: z.enum(["admin", "teaching"]).optional(),
});
export const assignmentSchema = z.strictObject({
  id: idSchema,
  teacherId: idSchema,
  teacherName: z.string().min(1),
  classKind: z.enum(["admin", "teaching"]),
  classId: idSchema,
  className: z.string().min(1),
  academicYearId: idSchema,
  semesterId: idSchema.nullable(),
  subject: z.string().min(1),
  isHead: z.boolean(),
  version: versionSchema,
  allowedActions: z.array(z.enum(["update", "delete"])),
});
export const assignmentListSchema = paginatedSchema(assignmentSchema);
export type Teacher = z.infer<typeof teacherSchema>;
export type TeacherListQuery = z.infer<typeof teacherListQuerySchema>;
export type AssignmentListQuery = z.infer<typeof assignmentListQuerySchema>;
export type TeacherAssignment = z.infer<typeof assignmentSchema>;
export const teacherExample: Teacher = {
  id: "01900000-0000-7000-8000-000000000001",
  name: "示例教师",
  gender: 1,
  phone: "138****0000",
  version: 0,
  allowedActions: [],
};
export const assignmentExample: TeacherAssignment = {
  id: "01900000-0000-7000-8000-000000000002",
  teacherId: teacherExample.id,
  teacherName: teacherExample.name,
  classId: "01900000-0000-7000-8000-000000000003",
  classKind: "admin",
  className: "初三(1)班",
  academicYearId: "01900000-0000-7000-8000-000000000004",
  semesterId: null,
  subject: "pe",
  isHead: true,
  version: 0,
  allowedActions: [],
};
