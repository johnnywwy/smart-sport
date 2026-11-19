import { z } from "zod";
import { versionSchema } from "./common.js";
import { onboardingDraftSchema } from "./onboarding.js";

/** 账号填写用户名或手机号；服务器自动定位已有账号，不接受客户端指定身份和角色。 */
export const onboardingAdministratorSchema = z.strictObject({
  version: versionSchema,
  data: z.strictObject({
    realName: z.string().trim().min(1).max(64),
    account: z.string().trim().min(1).max(64),
    email: z.email().max(128).optional(),
  }),
});
export const onboardingAdministratorResultSchema = z.strictObject({
  draft: onboardingDraftSchema,
  username: z.string(),
  accountCreated: z.boolean(),
  /** 仅创建结果返回新账号初始密码；已有账号为 null，不写入草稿和审计。 */
  initialPassword: z.string().nullable(),
});
export const onboardingAdministratorExample = {
  version: 6,
  data: { realName: "示例管理员", account: "school-admin-example" },
} as const;
export type OnboardingAdministrator = z.infer<
  typeof onboardingAdministratorSchema
>;
