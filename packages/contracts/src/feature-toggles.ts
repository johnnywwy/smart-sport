import { z } from "zod";
import { idSchema, timestampSchema, versionSchema } from "./common.js";

/**
 * 功能开关（T-191）：按 全局 → 学校 → 组织 三级作用域关停某项功能。
 * 最具体层级优先：组织行存在时以组织为准，其次学校，其次全局；无行默认开启。
 * 关闭后该功能从导航隐藏，接口返回 13007；登录、健康检查与开关管理本身不受影响。
 */
export const featureToggleScopeSchema = z.enum(["global", "school", "org"]);
export type FeatureToggleScope = z.infer<typeof featureToggleScopeSchema>;

export const featureToggleTargetSchema = z.strictObject({
  appCode: z.string().regex(/^[a-z][a-z0-9-]*$/),
  featureCode: z.string().regex(/^[a-z][a-z0-9-]*$/),
});

export const featureToggleSchema = z.strictObject({
  id: idSchema,
  scope: featureToggleScopeSchema,
  /** global 时为空；school 时为学校组织 id；org 时为目标组织 id。 */
  targetId: idSchema.nullable(),
  appCode: z.string().regex(/^[a-z][a-z0-9-]*$/),
  featureCode: z.string().regex(/^[a-z][a-z0-9-]*$/),
  enabled: z.boolean(),
  version: versionSchema,
  updatedAt: timestampSchema,
  /** DataTable 行动作：列表接口按当前身份计算，前端不自行推断。 */
  allowedActions: z.array(z.enum(["update", "delete"])),
});
export type FeatureToggle = z.infer<typeof featureToggleSchema>;

export const featureToggleListSchema = z.strictObject({
  items: z.array(featureToggleSchema),
});
export type FeatureToggleList = z.infer<typeof featureToggleListSchema>;

export const featureToggleSetSchema = z.strictObject({
  scope: featureToggleScopeSchema,
  targetId: idSchema.optional(),
  appCode: z.string().regex(/^[a-z][a-z0-9-]*$/),
  featureCode: z.string().regex(/^[a-z][a-z0-9-]*$/),
  enabled: z.boolean(),
  version: versionSchema.optional(),
});
export type FeatureToggleSet = z.infer<typeof featureToggleSetSchema>;

export const featureToggleDeleteSchema = z.strictObject({
  version: versionSchema,
});
export type FeatureToggleDelete = z.infer<typeof featureToggleDeleteSchema>;

/** 作用域解析结果：导航与守卫共用同一口径，不查 performed 过程。 */
export const effectiveFeatureSchema = z.strictObject({
  appCode: z.string().regex(/^[a-z][a-z0-9-]*$/),
  featureCode: z.string().regex(/^[a-z][a-z0-9-]*$/),
  enabled: z.boolean(),
  sourceScope: featureToggleScopeSchema.nullable(),
});
export type EffectiveFeature = z.infer<typeof effectiveFeatureSchema>;
