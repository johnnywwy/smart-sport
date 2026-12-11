import { z } from "zod";
import { agentDelegablePermissions } from "./apps/school.js";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

const delegable = new Set<string>(agentDelegablePermissions);

/** 学校可授予代理商的权限码；只允许委派清单内的动作，敏感查看等不在其中。 */
export const agentGrantPermissionSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((value) => delegable.has(value), { message: "不可授权的权限码" });

export const agentGrantStatusSchema = z.enum(["active", "expired", "revoked"]);
export const agentGrantSchoolParamsSchema = z.strictObject({
  schoolId: idSchema,
});
export const agentGrantParamsSchema = agentGrantSchoolParamsSchema.extend({
  id: idSchema,
});
export const agentGrantListQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  status: agentGrantStatusSchema.optional(),
});

const permissions = z
  .array(agentGrantPermissionSchema)
  .min(1)
  .max(64)
  .refine((value) => new Set(value).size === value.length, "权限码不能重复");

export const createAgentGrantSchema = z.strictObject({
  agentId: idSchema,
  permissions,
  validFrom: timestampSchema.optional(),
  // 到期日必填；缺省即被 schema 拒绝，不接受长期授权。
  validTo: timestampSchema,
  version: z.literal(0),
});
export const updateAgentGrantSchema = z.strictObject({
  permissions,
  validFrom: timestampSchema.optional(),
  validTo: timestampSchema,
  version: versionSchema,
});
export const revokeAgentGrantSchema = z.strictObject({
  reason: z.string().trim().min(2).max(200),
  version: versionSchema,
});

export const agentGrantSchema = z.strictObject({
  id: idSchema,
  schoolId: idSchema,
  agentId: idSchema,
  agentName: z.string().min(1).max(128),
  permissions: z.array(agentGrantPermissionSchema).min(1),
  validFrom: timestampSchema,
  validTo: timestampSchema,
  status: agentGrantStatusSchema,
  revokeReason: z.string().max(200).nullable(),
  version: versionSchema,
  allowedActions: z.array(z.enum(["update", "revoke"])),
});
export const agentGrantListSchema = paginatedSchema(agentGrantSchema);
export const agentGrantMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  status: agentGrantStatusSchema,
});
export const agentGrantAgentOptionSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1).max(128),
});
/** 可选代理商与到期日上限；没有当前学年时 validToMax 为 null，此时不能授权。 */
export const agentGrantOptionsSchema = z.strictObject({
  agents: z.array(agentGrantAgentOptionSchema).max(500),
  validToMax: timestampSchema.nullable(),
  /** 能否新建授权；由 school:agent-grant:create 单独判断，不从查看范围推断。 */
  canCreate: z.boolean(),
});

export type AgentGrantStatus = z.infer<typeof agentGrantStatusSchema>;
export type AgentGrantListQuery = z.infer<typeof agentGrantListQuerySchema>;
export type AgentGrant = z.infer<typeof agentGrantSchema>;
export type AgentGrantList = z.infer<typeof agentGrantListSchema>;
export type AgentGrantAgentOption = z.infer<typeof agentGrantAgentOptionSchema>;
export type AgentGrantOptions = z.infer<typeof agentGrantOptionsSchema>;
export type CreateAgentGrant = z.infer<typeof createAgentGrantSchema>;
export type UpdateAgentGrant = z.infer<typeof updateAgentGrantSchema>;
export type RevokeAgentGrant = z.infer<typeof revokeAgentGrantSchema>;
export type AgentGrantMutationResult = z.infer<
  typeof agentGrantMutationResultSchema
>;
