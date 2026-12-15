import { z } from "zod";
import { idSchema, timestampSchema } from "./common.js";

/**
 * 家长绑定契约（T-206）。
 * 绑定码由学生本人查看与刷新（6 位数字、7 天有效、刷新旧码作废）；
 * 家长绑定时须同时提供学校、学号、孩子姓名与绑定码，服务端校验姓名与
 * 学校库学生行精确一致才建监护关系；错误提示统一 10010，不区分错在哪一项。
 */
export const guardianRelationSchema = z.enum(["father", "mother", "other"]);
export type GuardianRelation = z.infer<typeof guardianRelationSchema>;

export const bindCodeResponseSchema = z.strictObject({
  /** 明文绑定码只在此响应中出现一次；库内只存 SHA-256 哈希。 */
  code: z.string().regex(/^\d{6}$/),
  expiresAt: timestampSchema,
});
export type BindCodeResponse = z.infer<typeof bindCodeResponseSchema>;

export const bindChildRequestSchema = z.strictObject({
  schoolId: idSchema,
  studentNo: z.string().trim().min(1).max(64),
  studentName: z.string().trim().min(1).max(64),
  code: z.string().regex(/^\d{6}$/),
  relation: guardianRelationSchema,
});
export type BindChildRequest = z.infer<typeof bindChildRequestSchema>;

export const guardianChildSchema = z.strictObject({
  studentIndexId: idSchema,
  studentId: idSchema.nullable(),
  schoolId: idSchema,
  schoolName: z.string().min(1).max(128),
  studentNo: z.string().min(1).max(64),
  studentName: z.string().min(1).max(64),
  relation: guardianRelationSchema,
  /** 孩子当前是否在读；毕业后保留只读关系，status 为 graduated/transferred_out 时前端只读展示。 */
  status: z.enum(["studying", "graduated", "transferred_out"]),
  boundAt: timestampSchema,
});
export type GuardianChild = z.infer<typeof guardianChildSchema>;

export const guardianChildrenResponseSchema = z.strictObject({
  items: z.array(guardianChildSchema),
});
export type GuardianChildrenResponse = z.infer<
  typeof guardianChildrenResponseSchema
>;

export const unbindChildRequestSchema = z.strictObject({
  studentIndexId: idSchema,
});
export type UnbindChildRequest = z.infer<typeof unbindChildRequestSchema>;
