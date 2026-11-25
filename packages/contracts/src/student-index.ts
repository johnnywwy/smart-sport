import { z } from "zod";

export const studentCheckStatusSchema = z.enum([
  "new",
  "graduated_elsewhere",
  "studying_elsewhere",
  "studying_here",
]);

export const studentCheckInputSchema = z.strictObject({
  idType: z.string().trim().min(1).max(64),
  idNo: z.string().trim().min(1).max(64),
});

export const studentCheckResultSchema = z.strictObject({
  status: studentCheckStatusSchema,
  schoolName: z.string().min(1).nullable(),
});

export type StudentCheckStatus = z.infer<typeof studentCheckStatusSchema>;
export type StudentCheckInput = z.infer<typeof studentCheckInputSchema>;
export type StudentCheckResult = z.infer<typeof studentCheckResultSchema>;

export const studentCheckExample: StudentCheckResult = {
  status: "new",
  schoolName: null,
};
