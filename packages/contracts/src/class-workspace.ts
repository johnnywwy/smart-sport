import { z } from "zod";
import {
  classGradeOptionSchema,
  classOptionsQuerySchema,
} from "./class-options.js";
import { classListQuerySchema } from "./classes.js";
import { idSchema } from "./common.js";

/** 兼容原列表参数，院系筛选不能替代服务端逐行范围过滤。 */
export const classWorkspaceListQuerySchema = classListQuerySchema.safeExtend({
  collegeId: idSchema.optional(),
  majorId: idSchema.optional(),
});
export const classWorkspaceOptionsQuerySchema = classOptionsQuerySchema;
const namedOption = z.strictObject({ id: idSchema, name: z.string().min(1) });
export const classWorkspaceOptionsSchema = z.strictObject({
  isUniversity: z.boolean(),
  grades: z.array(classGradeOptionSchema),
  colleges: z.array(
    namedOption.extend({
      /** 新增时只允许这些年级与该学院组合，防止两个合法候选拼成越权组合。 */
      gradeCodes: z.array(classGradeOptionSchema.shape.code),
    }),
  ),
  majors: z.array(namedOption.extend({ collegeId: idSchema })),
  canCreate: z.boolean(),
});
export type ClassWorkspaceListQuery = z.infer<
  typeof classWorkspaceListQuerySchema
>;
export type ClassWorkspaceOptions = z.infer<typeof classWorkspaceOptionsSchema>;
export const classWorkspaceOptionsExample: ClassWorkspaceOptions = {
  isUniversity: true,
  grades: [{ code: 41, name: "大一", stage: 4, entryYear: 2026 }],
  colleges: [
    {
      id: "01900000-0000-7000-8000-000000000001",
      name: "体育学院",
      gradeCodes: [41],
    },
  ],
  majors: [
    {
      id: "01900000-0000-7000-8000-000000000002",
      collegeId: "01900000-0000-7000-8000-000000000001",
      name: "体育教育",
    },
  ],
  canCreate: true,
};
