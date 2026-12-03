import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import {
  approveSubscriptionRequest,
  createSubscriptionRequest,
  refreshSubscriptions,
  subscriptionCapabilitiesOptions,
  subscriptionDetailOptions,
  subscriptionRequestsOptions,
  subscriptionsListOptions,
} from "./subscription-requests";

beforeEach(() => {
  request.mockReset();
});

it("列表与详情缓存按身份和学校隔离，并带真实分页筛选", async () => {
  const client = new QueryClient();
  const query = {
    page: 2,
    pageSize: 20,
    keyword: "实验",
    filters: { status: "grace" },
    deleted: false,
  };
  const key = subscriptionsListOptions("身份甲", query).queryKey;
  expect(subscriptionsListOptions("身份乙", query).queryKey).not.toEqual(key);
  expect(
    subscriptionsListOptions("身份甲", { ...query, page: 3 }).queryKey,
  ).not.toEqual(key);
  expect(subscriptionDetailOptions("身份甲", "学校甲").queryKey).not.toEqual(
    subscriptionDetailOptions("身份甲", "学校乙").queryKey,
  );
  expect(subscriptionRequestsOptions("身份甲", "学校甲").queryKey).not.toEqual(
    subscriptionCapabilitiesOptions("身份甲", "学校甲").queryKey,
  );
  request.mockResolvedValue({ items: [], total: 0, page: 2, pageSize: 20 });
  await client.fetchQuery(subscriptionsListOptions("身份甲", query));
  expect(String(request.mock.calls[0]?.[0])).toBe(
    "/api/v1/subscriptions?page=2&pageSize=20&keyword=%E5%AE%9E%E9%AA%8C&status=grace",
  );
});

it("提交与审核请求携带版本、幂等键和取消信号", async () => {
  request.mockResolvedValue({});
  const context = {
    intent: "submit",
    idempotencyKey: "幂等键",
    signal: new AbortController().signal,
  };
  await createSubscriptionRequest(
    "学校甲",
    {
      type: "renew",
      contractNo: "HT-1",
      serviceStart: "2026-12-01",
      serviceEnd: "2027-11-30",
      graceDays: 30,
      salesIdentityId: null,
      apps: [],
    },
    context,
  );
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/subscriptions/学校甲/requests",
  );
  const createOptions = request.mock.calls[0]?.[2] as {
    method: string;
    idempotencyKey: string;
  };
  expect(createOptions.method).toBe("POST");
  expect(createOptions.idempotencyKey).toBe("幂等键");

  request.mockClear();
  await approveSubscriptionRequest(
    "学校甲",
    "申请甲",
    { version: 4, comment: "同意" },
    context,
  );
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/subscriptions/学校甲/requests/申请甲/approve",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    body: { version: 4, comment: "同意" },
  });
});

it("审核或提交后同时刷新服务、申请与导航缓存", async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  await refreshSubscriptions(client, "身份甲");
  const keys = invalidate.mock.calls.map((call) => call[0]?.queryKey);
  expect(keys).toEqual(
    expect.arrayContaining([
      ["platform-subscriptions", "身份甲"],
      ["身份甲", "available-modules"],
      ["身份甲", "module-menus"],
      ["身份甲", "available-apps"],
      ["身份甲", "current-menus"],
    ]),
  );
});
