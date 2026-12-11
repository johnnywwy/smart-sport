import { z } from "zod";
import { idSchema } from "./common.js";

/**
 * 移动端登录契约（T-205）。
 * 学校搜索为公开接口：只返回已启用且服务未停用的学校名称与所在区县，
 * 不提供全量列表，调用方必须带关键字并按 IP 限流（服务端执行）。
 */
export const schoolSearchQuerySchema = z.strictObject({
  keyword: z.string().trim().min(1).max(64),
});
export type SchoolSearchQuery = z.infer<typeof schoolSearchQuerySchema>;

export const schoolSearchItemSchema = z.strictObject({
  schoolId: idSchema,
  name: z.string().min(1).max(128),
  /** 所在区县名称；学校未配置区划时为空字符串，前端展示时只显示学校名。 */
  regionName: z.string().max(64),
});
export type SchoolSearchItem = z.infer<typeof schoolSearchItemSchema>;

export const schoolSearchResponseSchema = z.strictObject({
  items: z.array(schoolSearchItemSchema).max(20),
});
export type SchoolSearchResponse = z.infer<typeof schoolSearchResponseSchema>;

/**
 * 学生登录：学校 + 学号 + 密码。学号在本校唯一，必须先选学校；
 * 服务端按 school_id + student_no 查 student_logins（只认 ready 映射），
 * 再走与账号登录相同的会话创建。失败提示不区分账号不存在与密码错误。
 */
export const studentLoginRequestSchema = z.strictObject({
  schoolId: idSchema,
  studentNo: z.string().trim().min(1).max(64),
  password: z.string().min(1),
});
export type StudentLoginRequest = z.infer<typeof studentLoginRequestSchema>;
