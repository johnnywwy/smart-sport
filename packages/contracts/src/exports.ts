import { z } from "zod";
import { classWorkspaceListQuerySchema } from "./class-workspace.js";
import { idSchema } from "./common.js";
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
 * 导出请求复用列表查询契约，`page` 被忽略、`pageSize` 只作为服务端取数块大小
 * 的提示；导出结果始终覆盖当前筛选条件下的全部可见数据。
 */
export const exportRequestSchema = z.discriminatedUnion("feature", [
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
]);
export type ExportRequest = z.infer<typeof exportRequestSchema>;

/** 导出是异步任务：立即返回任务与产物，前端按任务中心的同一契约轮询与下载。 */
export const exportResultSchema = z.strictObject({
  task: taskSchema,
  fileId: idSchema,
  rowCount: z.int().nonnegative(),
});
export type ExportResult = z.infer<typeof exportResultSchema>;
