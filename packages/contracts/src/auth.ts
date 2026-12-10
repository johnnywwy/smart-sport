import { z } from "zod";
import { idSchema, timestampSchema } from "./common.js";
import { identitySummarySchema } from "./identities.js";

// refresh 的令牌阶段由服务端会话决定，客户端不自行推断身份。
export const refreshAccessTokenSchema = z.object({
  accessToken: z.string().min(1),
});
export type RefreshAccessToken = z.infer<typeof refreshAccessTokenSchema>;

export const loginRequestSchema = z.object({
  account: z.string().trim().min(1),
  password: z.string().min(1),
  captchaId: z.string().min(1).optional(),
  captchaCode: z.string().min(1).optional(),
});
export const loginResponseSchema = z.object({
  accessToken: z.string().min(1),
  mustChangePassword: z.boolean(),
  identityCount: z.int().nonnegative(),
  selectedIdentity: identitySummarySchema.nullable(),
});
export const captchaResponseSchema = z.object({
  captchaId: z.string().min(1),
  image: z.string().min(1),
});
export const changePasswordRequestSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(1),
});
export const emptyResultSchema = z.null();
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

/** 刷新后从已验证的服务端会话恢复身份，不从浏览器持久化令牌推断。 */
export const authSessionSchema = z.object({
  mustChangePassword: z.boolean(),
  identityCount: z.int().nonnegative(),
  currentIdentity: identitySummarySchema.nullable(),
});
export type AuthSession = z.infer<typeof authSessionSchema>;

export const userSessionItemSchema = z.strictObject({
  id: idSchema,
  current: z.boolean(),
  /** 仅本人会话列表返回真实选择身份；管理员强制下线列表不暴露他人身份详情。 */
  identity: identitySummarySchema.nullable(),
  client: z.enum(["admin", "mobile"]),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: timestampSchema,
  lastActiveAt: timestampSchema,
  expiresAt: timestampSchema,
  allowedActions: z.array(z.enum(["revoke"])),
});
export const userSessionsSchema = z.strictObject({
  items: z.array(userSessionItemSchema),
});
export const userSessionParamsSchema = z.strictObject({
  id: idSchema,
});
export const forceLogoutParamsSchema = z.strictObject({
  id: idSchema,
});
export const forceLogoutRequestSchema = z.strictObject({
  orgId: idSchema,
});
export type UserSessionItem = z.infer<typeof userSessionItemSchema>;
export type UserSessions = z.infer<typeof userSessionsSchema>;
export type ForceLogoutRequest = z.infer<typeof forceLogoutRequestSchema>;

/** 邮箱验证码用途；本轮只开放找回密码，其余用途保留契约待后续入口接入。 */
export const emailCodePurposeSchema = z.enum([
  "reset_password",
  "bind_email",
  "confirm",
]);
export type EmailCodePurpose = z.infer<typeof emailCodePurposeSchema>;
export const emailCodeRequestSchema = z.strictObject({
  email: z.email().max(128),
  purpose: emailCodePurposeSchema,
});
export type EmailCodeRequest = z.infer<typeof emailCodeRequestSchema>;
export const resetPasswordRequestSchema = z.strictObject({
  email: z.email().max(128),
  code: z.string().regex(/^\d{6}$/),
  newPassword: z.string().min(1),
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;
