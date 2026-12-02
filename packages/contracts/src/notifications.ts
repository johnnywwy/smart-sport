import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
} from "./common.js";

/** 站内消息只按类别区分来源：任务完成、待办、服务到期与系统公告。 */
export const notificationCategorySchema = z.enum([
  "task",
  "todo",
  "subscription",
  "system",
]);
/** 消息归属当前登录客户端，管理端与移动端互不可见。 */
export const notificationClientSchema = z.enum(["admin", "mobile"]);
export const notificationListQuerySchema = paginationQuerySchema
  .extend({
    unread: z
      .union([z.literal(true), z.literal("true")])
      .transform(() => true)
      .optional(),
  })
  .strict();
export const notificationParamsSchema = z.strictObject({ id: idSchema });
export const notificationSchema = z.strictObject({
  id: idSchema,
  category: notificationCategorySchema,
  title: z.string().min(1),
  content: z.string().min(1),
  link: z.string().min(1).nullable(),
  readAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
});
/** 未读数不受 `unread` 过滤影响，供顶栏角标在任意分页下取值。 */
export const notificationListSchema = paginatedSchema(
  notificationSchema,
).extend({
  unreadCount: z.int().nonnegative(),
});
/** 一键已读返回实际影响的条数，便于前端即时刷新角标。 */
export const notificationReadAllResultSchema = z.strictObject({
  updated: z.int().nonnegative(),
});
export type NotificationCategory = z.infer<typeof notificationCategorySchema>;
export type NotificationClient = z.infer<typeof notificationClientSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type NotificationList = z.infer<typeof notificationListSchema>;
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
export type NotificationReadAllResult = z.infer<
  typeof notificationReadAllResultSchema
>;
