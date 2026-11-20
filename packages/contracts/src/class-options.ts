import { z } from "zod";
import { classCalendarQuerySchema } from "./classes.js";
import { schoolStageSchema } from "./school-profiles.js";

/** 候选按所选动作独立计算，不能拿查看范围作为新增范围。 */
export const classOptionsQuerySchema = classCalendarQuerySchema.extend({
  action: z.enum(["view", "create"]),
});
export const classGradeOptionSchema = z
  .strictObject({
    code: z
      .int()
      .refine(
        (code) =>
          [
            11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 31, 32, 33, 41, 42, 43, 44,
            45,
          ].includes(code),
        "年级无效",
      ),
    name: z.string().min(1),
    stage: schoolStageSchema,
    entryYear: z.int().min(1).max(9998),
  })
  .refine((grade) => Math.floor(grade.code / 10) === grade.stage, {
    path: ["code"],
    message: "年级与学段不匹配",
  });
export const classOptionsSchema = z.strictObject({
  grades: z.array(classGradeOptionSchema),
  /** 当前只开放已具备依赖的中小学新增；无可用范围或不可写时为false。 */
  canCreate: z.boolean(),
});
export type ClassOptionsQuery = z.infer<typeof classOptionsQuerySchema>;
export type ClassOptions = z.infer<typeof classOptionsSchema>;
export type ClassGradeOption = z.infer<typeof classGradeOptionSchema>;
export const classOptionsExample: ClassOptions = {
  grades: [{ code: 23, name: "初三", stage: 2, entryYear: 2024 }],
  canCreate: true,
};
