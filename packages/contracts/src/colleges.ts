import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

export const collegeSchoolParamsSchema = z.strictObject({ schoolId: idSchema });
export const collegeParamsSchema = collegeSchoolParamsSchema.extend({
  id: idSchema,
});
export const collegeListQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  keyword: z.string().trim().max(100).optional(),
  deleted: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});
export const majorListQuerySchema = collegeListQuerySchema.extend({
  collegeId: idSchema.optional(),
});
const name = z.string().trim().min(1).max(100);
const sort = z.int().min(-2147483648).max(2147483647);
export const createCollegeSchema = z.strictObject({
  name,
  sort: sort.default(0),
});
export const updateCollegeSchema = z.strictObject({
  name,
  sort,
  version: versionSchema,
});
export const createMajorSchema = z.strictObject({ name, collegeId: idSchema });
export const updateMajorSchema = createMajorSchema.extend({
  version: versionSchema,
});
export const deleteCollegeResourceSchema = z.strictObject({
  version: versionSchema,
});
export const restoreCollegeResourceSchema = z.strictObject({
  version: versionSchema,
});
export const collegeMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});
const allowedActions = z.array(z.enum(["update", "delete", "restore"]));
export const collegeSchema = z.strictObject({
  id: idSchema,
  name,
  sort,
  version: versionSchema,
  deletedAt: timestampSchema.nullable().optional(),
  allowedActions,
});
export const majorSchema = z.strictObject({
  id: idSchema,
  name,
  collegeId: idSchema,
  collegeName: name,
  version: versionSchema,
  deletedAt: timestampSchema.nullable().optional(),
  allowedActions,
});
export const collegeListSchema = paginatedSchema(collegeSchema);
export const majorListSchema = paginatedSchema(majorSchema);
export type CollegeListQuery = z.infer<typeof collegeListQuerySchema>;
export type MajorListQuery = z.infer<typeof majorListQuerySchema>;
export type CreateCollege = z.infer<typeof createCollegeSchema>;
export type UpdateCollege = z.infer<typeof updateCollegeSchema>;
export type CreateMajor = z.infer<typeof createMajorSchema>;
export type UpdateMajor = z.infer<typeof updateMajorSchema>;
export type DeleteCollegeResource = z.infer<typeof deleteCollegeResourceSchema>;
export type RestoreCollegeResource = z.infer<
  typeof restoreCollegeResourceSchema
>;
export type College = z.infer<typeof collegeSchema>;
export type Major = z.infer<typeof majorSchema>;
export const collegeExample: College = {
  id: "01955635-2780-7000-8000-000000000001",
  name: "体育学院",
  sort: 0,
  version: 0,
  allowedActions: ["update", "delete"],
};
export const majorExample: Major = {
  id: "01955635-2780-7000-8000-000000000002",
  name: "体育教育",
  collegeId: collegeExample.id,
  collegeName: collegeExample.name,
  version: 0,
  allowedActions: ["update", "delete"],
};
