import {
  notificationListSchema,
  notificationReadAllResultSchema,
  notificationSchema,
} from "@smart-sport/contracts";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

const PAGE_SIZE = 20;

export function notificationsKey() {
  const state = useSession.getState();
  return [
    "mobile",
    state.generation,
    state.currentIdentity?.id,
    "notifications",
  ] as const;
}

/** 消息列表分页（每页 20 条，与后台口径一致）。 */
export function useNotificationsInfinite() {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  return useInfiniteQuery({
    queryKey: ["mobile", generation, identityId, "notifications"],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      apiClient.request(
        `/api/v1/notifications?page=${pageParam}&pageSize=${PAGE_SIZE}`,
        notificationListSchema,
        { signal },
      ),
    getNextPageParam: (last) =>
      last.items.length >= last.pageSize &&
      last.page * last.pageSize < last.total
        ? last.page + 1
        : undefined,
  });
}

/** 未读数角标：跟列表同一数据源，任意分页下可取。 */
export function useUnreadCount() {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const query = useQueryClient().getQueryData<{
    pages: { unreadCount: number }[];
  }>(["mobile", generation, identityId, "notifications"]);
  return query?.pages[0]?.unreadCount ?? 0;
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiClient.request(
        `/api/v1/notifications/${id}/read`,
        notificationSchema,
        { method: "POST" },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: notificationsKey() });
    },
  });
}

export function useReadAllNotifications() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiClient.request(
        "/api/v1/notifications/read-all",
        notificationReadAllResultSchema,
        { method: "POST" },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: notificationsKey() });
    },
  });
}
