import { z } from "zod";
import { idSchema } from "./common.js";

const subjectSchema = z.string().trim().min(1).max(32).default("pe");

export const assignmentInputItemSchema = z
  .strictObject({
    classKind: z.enum(["admin", "teaching"]),
    classId: idSchema,
    subject: subjectSchema,
    isHead: z.boolean().default(false),
  })
  .refine(
    (item) => item.classKind === "admin" || !item.isHead,
    "教学班不能设为班主任",
  );

export const batchSetAssignmentsSchema = z
  .strictObject({
    teacherId: idSchema,
    items: z.array(assignmentInputItemSchema).max(200),
  })
  .refine((input) => {
    const seen = new Set<string>();
    for (const item of input.items) {
      const key = `${item.classKind}:${item.classId.toLowerCase()}:${item.subject.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
    }
    return true;
  }, "同一班级与科目不能重复安排");

export const batchSetAssignmentsResultSchema = z.strictObject({
  teacherId: idSchema,
  createdCount: z.number().int().nonnegative(),
  updatedCount: z.number().int().nonnegative(),
  deletedCount: z.number().int().nonnegative(),
});

export const copyAssignmentsFromLastYearSchema = z.strictObject({
  mode: z.enum(["skip_existing", "replace"]).default("skip_existing"),
});

export const copyAssignmentsResultSchema = z.strictObject({
  sourceAcademicYearId: idSchema,
  targetAcademicYearId: idSchema,
  copiedCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
});

export type AssignmentInputItem = z.infer<typeof assignmentInputItemSchema>;
export type BatchSetAssignments = z.infer<typeof batchSetAssignmentsSchema>;
export type BatchSetAssignmentsResult = z.infer<
  typeof batchSetAssignmentsResultSchema
>;
export type CopyAssignmentsFromLastYear = z.infer<
  typeof copyAssignmentsFromLastYearSchema
>;
export type CopyAssignmentsResult = z.infer<typeof copyAssignmentsResultSchema>;

export const assignmentMutationExamples = {
  batchSet: batchSetAssignmentsSchema.parse({
    teacherId: "01900000-0000-7000-8000-000000000001",
    items: [
      {
        classKind: "admin",
        classId: "01900000-0000-7000-8000-000000000003",
        subject: "pe",
        isHead: true,
      },
    ],
  }),
  copyFromLastYear: copyAssignmentsFromLastYearSchema.parse({}),
};
