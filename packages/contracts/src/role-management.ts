import { z } from "zod";
import { idSchema, versionSchema } from "./common.js";
import { identityTypeSchema } from "./identities.js";
import { dataScopeSchema, grantSchema } from "./permissions.js";
import {
  presetFeatureGrantSchema,
  presetTemplateGrantsSchema,
} from "./preset-role-management.js";

export const roleParamsSchema = z.strictObject({ id: idSchema });
export const roleListQuerySchema = z.strictObject({
  identityType: identityTypeSchema.optional(),
});
export const createRoleSchema = z.strictObject({
  name: z.string().trim().min(1).max(64),
  baseRoleId: idSchema,
  dataScope: dataScopeSchema,
});
export const saveRoleGrantsSchema = z.strictObject({
  version: versionSchema,
  dataScope: dataScopeSchema,
  grants: presetTemplateGrantsSchema,
});
export const resetRoleSchema = z.strictObject({ version: versionSchema });
export const roleSummarySchema = z.object({
  id: idSchema,
  name: z.string(),
  kind: z.enum(["preset", "custom"]),
  identityType: identityTypeSchema,
  baseRoleId: idSchema.nullable(),
  baseRoleName: z.string().nullable(),
  dataScope: dataScopeSchema,
  remark: z.string().nullable(),
  version: versionSchema,
  modified: z.boolean(),
  allowedActions: z.array(z.enum(["update", "reset"])),
});
export const roleListSchema = z.array(roleSummarySchema);
export const roleDetailSchema = roleSummarySchema.extend({
  grants: z.array(
    presetFeatureGrantSchema.extend({
      appName: z.string(),
      featureName: z.string(),
      baseGrant: grantSchema,
      modified: z.boolean(),
    }),
  ),
});
export type CreateRole = z.infer<typeof createRoleSchema>;
export type SaveRoleGrants = z.infer<typeof saveRoleGrantsSchema>;
export type ResetRole = z.infer<typeof resetRoleSchema>;
export type RoleSummary = z.infer<typeof roleSummarySchema>;
export type RoleDetail = z.infer<typeof roleDetailSchema>;

/** 角色预览：按该角色最终档位计算可见导航，与真实登录的过滤同源（模块声明 + 菜单显示覆盖）。 */
export const rolePreviewSchema = z.strictObject({
  roleId: idSchema,
  identityType: identityTypeSchema,
  /** 该角色可进入的导航模块及每模块的分组菜单；模块按声明顺序，无菜单的模块不出现。 */
  modules: z.array(
    z.strictObject({
      code: z.string().min(1),
      name: z.string().min(1),
      groups: z.array(
        z.strictObject({
          key: z.string().min(1),
          name: z.string().min(1),
          menus: z.array(
            z.strictObject({
              key: z.string().min(1),
              name: z.string().min(1),
              path: z.string().startsWith("/"),
            }),
          ),
        }),
      ),
    }),
  ),
  /** 按当前组织边界与该角色数据范围估算的可见学校数；学校组织固定为本校 1 或 0。 */
  estimatedSchoolCount: z.int().nonnegative(),
});
export type RolePreview = z.infer<typeof rolePreviewSchema>;
