import { z } from "zod";
import { agentGrantOverviewQuerySchema } from "./agent-grant-overview.js";
import { classWorkspaceListQuerySchema } from "./class-workspace.js";
import { collegeListQuerySchema, majorListQuerySchema } from "./colleges.js";
import { idSchema } from "./common.js";
import { scoreRecordListQuerySchema } from "./scores.js";
import { studentListQuerySchema } from "./students.js";
import { taskSchema } from "./tasks.js";
import { teacherListQuerySchema } from "./teachers.js";
import { teachingClassListQuerySchema } from "./teaching-classes.js";

/**
 * 导出功能白名单。每一项都对应一条已有列表查询，导出按同一份筛选条件取数，
 * 不接受客户端提交任意字段；未列入的功能不能通过通用导出接口导出。
 */
export const exportFeatureSchema = z.enum([
  "student",
  "class",
  "teacher",
  "teaching-class",
  "college",
  "major",
  "score",
  "agent-grant-overview",
  "rope-pk-report",
]);
export type ExportFeature = z.infer<typeof exportFeatureSchema>;

export const exportOptionsQuerySchema = z.strictObject({
  feature: exportFeatureSchema,
});
export type ExportOptionsQuery = z.infer<typeof exportOptionsQuerySchema>;

/** `canExport` 与 `canViewSensitive` 相互独立，不能借查看或导入权限推断。 */
export const exportOptionsSchema = z.strictObject({
  canExport: z.boolean(),
  canViewSensitive: z.boolean(),
});
export type ExportOptions = z.infer<typeof exportOptionsSchema>;

/**
 * 跳绳连麦 PK 战报导出查询（T-240）：只按房间 id 取聚合行，
 * 产物只有校名、班级展示名与计数，服务端在 worker 里重新校验参赛归属与权限。
 */
export const ropePkReportQuerySchema = z.strictObject({
  roomId: idSchema,
});
export type RopePkReportQuery = z.infer<typeof ropePkReportQuerySchema>;

/**
 * 导出请求复用列表查询契约，`page` 被忽略、`pageSize` 只作为服务端取数块大小
 * 的提示；导出结果始终覆盖当前筛选条件下的全部可见数据。
 * `agent-grant-overview` 是平台级只读导出：走平台接口、按相同查询条件取数，
 * 不接受 `includeSensitive`，产物归导出身份本身。
 */
export const exportRequestSchema = z.discriminatedUnion("feature", [
  z.strictObject({
    feature: z.literal("agent-grant-overview"),
    query: agentGrantOverviewQuerySchema,
  }),
  z.strictObject({
    feature: z.literal("student"),
    includeSensitive: z.boolean().default(false),
    query: studentListQuerySchema.strict(),
  }),
  z.strictObject({
    feature: z.literal("class"),
    query: classWorkspaceListQuerySchema,
  }),
  z.strictObject({
    feature: z.literal("teacher"),
    includeSensitive: z.boolean().default(false),
    query: teacherListQuerySchema.strict(),
  }),
  z.strictObject({
    feature: z.literal("teaching-class"),
    query: teachingClassListQuerySchema.strict(),
  }),
  z.strictObject({
    feature: z.literal("college"),
    query: collegeListQuerySchema,
  }),
  z.strictObject({
    feature: z.literal("major"),
    query: majorListQuerySchema,
  }),
  z.strictObject({
    feature: z.literal("score"),
    query: scoreRecordListQuerySchema,
  }),
  z.strictObject({
    feature: z.literal("rope-pk-report"),
    query: ropePkReportQuerySchema,
  }),
]);
export type ExportRequest = z.infer<typeof exportRequestSchema>;

/**
 * 导出是异步任务：请求线程只登记任务并立即返回，生成由 worker 消费完成；
 * 文件与行数在任务终态通过任务中心的 `result_file_id` 与 summary 获取。
 */
export const exportResultSchema = z.strictObject({
  task: taskSchema,
});
export type ExportResult = z.infer<typeof exportResultSchema>;
