import { z } from "zod";
import { idSchema } from "./common.js";
/** 列表的查看范围不能推断新增范围；选中学院后单独校验其专业新增能力。 */
export const collegeCapabilitiesQuerySchema = z.strictObject({
  collegeId: idSchema.optional(),
});
export const collegeCapabilitiesSchema = z.strictObject({
  canCreateCollege: z.boolean(),
  canCreateMajor: z.boolean(),
});
export type CollegeCapabilitiesQuery = z.infer<
  typeof collegeCapabilitiesQuerySchema
>;
export const collegeCapabilitiesExample = {
  canCreateCollege: false,
  canCreateMajor: true,
} satisfies z.infer<typeof collegeCapabilitiesSchema>;
