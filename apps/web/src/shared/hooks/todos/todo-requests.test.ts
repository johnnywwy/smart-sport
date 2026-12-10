import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../api/client", () => ({ apiClient: { request } }));

import { recentTodosOptions, todoHref } from "./todo-requests";

beforeEach(() => request.mockReset());

it("最近待办按身份隔离并只取待处理前五条", async () => {
  request.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 5,
    pendingCount: 0,
  });
  const client = new QueryClient();
  await client.fetchQuery(recentTodosOptions({ identityId: "actor" }));
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/todos?tab=pending&page=1&pageSize=5",
  );
  expect(recentTodosOptions({ identityId: "actor" }).queryKey).not.toEqual(
    recentTodosOptions({ identityId: "other" }).queryKey,
  );
});

it("待办跳转只映射到已存在页面", () => {
  expect(todoHref("transfer_confirm")).toBe("/m/base/transfers");
  expect(todoHref("promotion_confirm")).toBe("/m/base/transfers");
  expect(todoHref("subscription_review")).toBe(
    "/m/platform-admin/subscriptions",
  );
});
