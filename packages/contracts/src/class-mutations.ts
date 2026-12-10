import { z } from "zod";
import { idSchema, versionSchema } from "./common.js";

const fields = {
  stage: z.int().min(1).max(4),
  entryYear: z.int().min(1).max(9998),
  classNo: z.int().positive().max(2147483647),
  name: z.string().trim().min(1).max(100).nullable().default(null),
  collegeId: idSchema.nullable().default(null),
  majorId: idSchema.nullable().default(null),
  status: z.union([z.literal(0), z.literal(1)]).default(1),
};
const university = (input: {
  stage: number;
  collegeId: string | null;
  majorId: string | null;
}) =>
  input.stage === 4
    ? input.collegeId !== null && input.majorId !== null
    : input.collegeId === null && input.majorId === null;
export const createClassSchema = z.strictObject(fields).refine(university, {
  path: ["majorId"],
  message: "大学班级须选择学院与专业，其他学段不能填写",
});
/** 编辑提交完整班级字段；学年学期沿用查询参数，版本必须显式提供。 */
export const updateClassSchema = z
  .strictObject({ ...fields, version: versionSchema })
  .refine(university, {
    path: ["majorId"],
    message: "大学班级须选择学院与专业，其他学段不能填写",
  });
export const deleteClassSchema = z.strictObject({ version: versionSchema });
export const restoreClassSchema = z.strictObject({ version: versionSchema });
export const classMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});
export type CreateClass = z.infer<typeof createClassSchema>;
export type UpdateClass = z.infer<typeof updateClassSchema>;
export type DeleteClass = z.infer<typeof deleteClassSchema>;
export type RestoreClass = z.infer<typeof restoreClassSchema>;
export const createClassExample: CreateClass = {
  stage: 2,
  entryYear: 2026,
  classNo: 1,
  name: null,
  collegeId: null,
  majorId: null,
  status: 1,
};
