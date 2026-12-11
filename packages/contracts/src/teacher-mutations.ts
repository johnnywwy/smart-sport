import { z } from "zod";
import { idSchema, versionSchema } from "./common.js";

const phoneSchema = z.string().regex(/^1[3-9]\d{9}$/, "请输入有效的手机号");
const nameSchema = z.string().trim().min(1).max(64);
export const createTeacherSchema = z.strictObject({
  account: z.discriminatedUnion("mode", [
    z.strictObject({
      mode: z.literal("new"),
      username: z.string().trim().min(1).max(64),
      realName: nameSchema,
      phone: phoneSchema.optional(),
      email: z.email().max(128).optional(),
    }),
    z.strictObject({
      mode: z.literal("existing"),
      account: z.string().trim().min(1).max(128),
      confirmed: z.literal(true),
    }),
  ]),
  name: nameSchema,
  gender: z.union([z.literal(1), z.literal(2)]),
  phone: phoneSchema.nullable().optional(),
  title: z.string().trim().min(1).max(128).nullable().default(null),
});
export const teacherMutationResultSchema = z.strictObject({
  teacherId: idSchema,
  memberId: idSchema,
  accountCreated: z.boolean(),
  initialPassword: z.string().nullable(),
});
export const updateTeacherSchema = z
  .strictObject({
    version: versionSchema,
    name: nameSchema.optional(),
    gender: z.union([z.literal(1), z.literal(2)]).optional(),
    phone: phoneSchema.nullable().optional(),
    title: z.string().trim().min(1).max(128).nullable().optional(),
  })
  .refine(
    (input) =>
      input.name !== undefined ||
      input.gender !== undefined ||
      input.phone !== undefined ||
      input.title !== undefined,
    "请至少修改一个字段",
  );
export const deleteTeacherSchema = z.strictObject({ version: versionSchema });
export const restoreTeacherSchema = z.strictObject({ version: versionSchema });
export type CreateTeacher = z.infer<typeof createTeacherSchema>;
export type UpdateTeacher = z.infer<typeof updateTeacherSchema>;
export type DeleteTeacher = z.infer<typeof deleteTeacherSchema>;
export type RestoreTeacher = z.infer<typeof restoreTeacherSchema>;
export const teacherMutationExamples = {
  create: createTeacherSchema.parse({
    account: {
      mode: "new",
      username: "teacher-example",
      realName: "示例教师",
    },
    name: "示例教师",
    gender: 1,
  }),
  append: createTeacherSchema.parse({
    account: { mode: "existing", account: "teacher-example", confirmed: true },
    name: "示例教师",
    gender: 1,
  }),
};
