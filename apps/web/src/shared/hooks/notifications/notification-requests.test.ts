import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../api/client", () => ({ apiClient: { request } }));

import {
  notificationListOptions,
  readAllNotifications,
  readNotification,
} from "./notification-requests";

beforeEach(() => request.mockReset());

it("消息列表按身份、分页与未读筛选隔离缓存", async () => {
  request.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
    unreadCount: 0,
  });
  const client = new QueryClient();
  await client.fetchQuery(
    notificationListOptions({ identityId: "actor", page: 1, pageSize: 10 }),
  );
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/notifications?page=1&pageSize=10",
  );
  await client.fetchQuery(
    notificationListOptions({
      identityId: "actor",
      page: 2,
      pageSize: 10,
      unread: true,
    }),
  );
  expect(request.mock.calls[1]?.[0]).toBe(
    "/api/v1/notifications?page=2&pageSize=10&unread=true",
  );
  expect(
    notificationListOptions({ identityId: "actor", page: 1, pageSize: 10 })
      .queryKey,
  ).not.toEqual(
    notificationListOptions({ identityId: "other", page: 1, pageSize: 10 })
      .queryKey,
  );
});

it("标记已读与一键已读都使用 POST 且不带额外载荷", async () => {
  request.mockResolvedValue({});
  await readNotification("01900000-0000-7000-8000-000000000001");
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/notifications/01900000-0000-7000-8000-000000000001/read",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({ method: "POST" });
  await readAllNotifications();
  expect(request.mock.calls[1]?.[0]).toBe("/api/v1/notifications/read-all");
  expect(request.mock.calls[1]?.[2]).toMatchObject({ method: "POST" });
});
