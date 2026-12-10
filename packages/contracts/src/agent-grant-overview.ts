import { z } from "zod";
import {
  agentGrantPermissionSchema,
  agentGrantStatusSchema,
} from "./agent-grants.js";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

/** 平台代理商授权总览查询；keyword 同时匹配学校名称与代理商名称。 */
export const agentGrantOverviewQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  keyword: z.string().trim().min(1).max(128).optional(),
  status: agentGrantStatusSchema.optional(),
  agentId: idSchema.optional(),
  schoolId: idSchema.optional(),
});

/** 总览为只读视图：不返回可执行写动作，增改收回仍走学校侧接口。 */
export const agentGrantOverviewSchema = z.strictObject({
  id: idSchema,
  schoolId: idSchema,
  schoolName: z.string().min(1).max(128),
  agentId: idSchema,
  agentName: z.string().min(1).max(128),
  permissions: z.array(agentGrantPermissionSchema).min(1),
  validFrom: timestampSchema,
  validTo: timestampSchema,
  status: agentGrantStatusSchema,
  revokeReason: z.string().max(200).nullable(),
  version: versionSchema,
  allowedActions: z.array(z.literal("view")),
});
export const agentGrantOverviewListSchema = paginatedSchema(
  agentGrantOverviewSchema,
);

/**
 * 总览能力只回答当前身份是否具备导出动作。
 * canExport 由 platform:grant:export 单独判断，不能从查看权限推断；
 * 导出走异步任务（POST /platform/agent-grants/exports），按当前查询条件取数。
 */
export const agentGrantOverviewOptionsSchema = z.strictObject({
  canExport: z.boolean(),
});

export type AgentGrantOverviewQuery = z.infer<
  typeof agentGrantOverviewQuerySchema
>;
export type AgentGrantOverview = z.infer<typeof agentGrantOverviewSchema>;
export type AgentGrantOverviewList = z.infer<
  typeof agentGrantOverviewListSchema
>;
export type AgentGrantOverviewOptions = z.infer<
  typeof agentGrantOverviewOptionsSchema
>;
