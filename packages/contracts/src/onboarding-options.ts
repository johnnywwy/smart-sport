import { z } from "zod";
import { idSchema } from "./common.js";

/** 向导入口能力和本公司可用负责身份；不从角色名称推断写入权限。 */
export const onboardingOptionsSchema = z.strictObject({
  allowedActions: z.array(z.enum(["create", "update"])),
  sales: z.array(z.strictObject({ id: idSchema, name: z.string() })),
});
export const onboardingOptionsExample = {
  allowedActions: [],
  sales: [],
} as const;
export type OnboardingOptions = z.infer<typeof onboardingOptionsSchema>;
