import { z } from "zod";
import { idSchema, timestampSchema } from "./common.js";

/**
 * 前端错误上报（T-194）。
 * 只接收浏览器侧自报的错误摘要：全部字段限长，服务端再次脱敏后落库，
 * 不记录页面参数、表单值与任何令牌；按内容指纹去重，重复上报累加次数。
 */
export const clientErrorReportSchema = z.strictObject({
  kind: z.enum(["render", "window", "promise"]),
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).optional(),
  /** 页面路径（不含查询串与哈希），最长 200。 */
  route: z.string().max(200).optional(),
  userAgent: z.string().max(300).optional(),
  occurredAt: timestampSchema.optional(),
});

export const clientErrorAcceptedSchema = z.strictObject({
  id: idSchema,
  deduplicated: z.boolean(),
});

export type ClientErrorReport = z.infer<typeof clientErrorReportSchema>;
export type ClientErrorAccepted = z.infer<typeof clientErrorAcceptedSchema>;
