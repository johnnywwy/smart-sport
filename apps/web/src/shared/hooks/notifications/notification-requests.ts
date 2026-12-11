import {
  type Notification,
  type NotificationList,
  type NotificationReadAllResult,
  notificationListSchema,
  notificationReadAllResultSchema,
  notificationSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../api/client";

/**
 * 顶栏消息按当前身份隔离缓存；存在未读消息时低频轮询角标，
 * 全部已读后停止轮询，避免空转。
 */
export function notificationListOptions(input: {
  identityId: string;
  page: number;
  pageSize: number;
  unread?: boolean;
}) {
  const params = new URLSearchParams({
    page: String(input.page),
    pageSize: String(input.pageSize),
  });
  if (input.unread) params.set("unread", "true");
  return queryOptions({
    queryKey: [
      input.identityId,
      "notifications",
      input.page,
      input.pageSize,
      input.unread ? "unread" : "all",
    ],
    queryFn: ({ signal }) =>
      apiClient.request<NotificationList>(
        `/api/v1/notifications?${params.toString()}`,
        notificationListSchema,
        { signal, notify: false },
      ),
    refetchInterval: (query) =>
      (query.state.data?.unreadCount ?? 0) > 0 ? 30000 : false,
  });
}

/** 单条已读幂等；重复标记返回同一行，不递增版本。 */
export function readNotification(id: string): Promise<Notification> {
  return apiClient.request(
    `/api/v1/notifications/${id}/read`,
    notificationSchema,
    {
      method: "POST",
    },
  );
}

export function readAllNotifications(): Promise<NotificationReadAllResult> {
  return apiClient.request(
    "/api/v1/notifications/read-all",
    notificationReadAllResultSchema,
    { method: "POST" },
  );
}
