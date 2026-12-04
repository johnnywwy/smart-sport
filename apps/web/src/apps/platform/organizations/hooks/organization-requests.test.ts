import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import {
  createOrganization,
  organizationCapabilitiesOptions,
  organizationsListOptions,
  refreshOrganizations,
  toggleOrganization,
  updateOrganization,
} from "./organization-requests";

beforeEach(() => {
  request.mockReset();
});

it("列表与能力缓存按身份隔离，并带真实分页筛选", async () => {
  const client = new QueryClient();
  const query = {
    page: 2,
    pageSize: 20,
    keyword: "杭州",
    filters: { type: "bureau" },
    deleted: false,
  };
  const key = organizationsListOptions("身份甲", query).queryKey;
  expect(organizationsListOptions("身份乙", query).queryKey).not.toEqual(key);
  expect(
    organizationsListOptions("身份甲", { ...query, page: 3 }).queryKey,
  ).not.toEqual(key);
  expect(organizationCapabilitiesOptions("身份甲").queryKey).not.toEqual(key);

  request.mockResolvedValue({ items: [], total: 0, page: 2, pageSize: 20 });
  await client.fetchQuery(organizationsListOptions("身份甲", query));
  expect(String(request.mock.calls[0]?.[0])).toBe(
    "/api/v1/orgs?page=2&pageSize=20&keyword=%E6%9D%AD%E5%B7%9E&type=bureau",
  );
  request.mockClear();
  await client.fetchQuery(organizationCapabilitiesOptions("身份甲"));
  expect(String(request.mock.calls[0]?.[0])).toBe("/api/v1/orgs/options");
});

it("新增、修改与启停请求携带正确字段与提交上下文", async () => {
  request.mockResolvedValue({});
  const context = {
    idempotencyKey: "幂等键",
    signal: new AbortController().signal,
  };
  await createOrganization(
    { type: "bureau", name: "杭州市教育局", regionCode: "330100" },
    context,
  );
  expect(request.mock.calls[0]?.[0]).toBe("/api/v1/orgs");
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    idempotencyKey: "幂等键",
  });

  request.mockClear();
  await updateOrganization(
    "机构甲",
    { name: "杭州市教育局", regionCode: "330100", version: 1 },
    context,
  );
  expect(request.mock.calls[0]?.[0]).toBe("/api/v1/orgs/机构甲");
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "PATCH",
    body: { name: "杭州市教育局", regionCode: "330100", version: 1 },
  });

  request.mockClear();
  await toggleOrganization("机构甲", { enabled: false, version: 2 });
  expect(request.mock.calls[0]?.[0]).toBe("/api/v1/orgs/机构甲/toggle");
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    body: { enabled: false, version: 2 },
  });
});

it("写操作后刷新机构列表与能力缓存", async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  await refreshOrganizations(client, "身份甲");
  expect(invalidate.mock.calls.map((call) => call[0]?.queryKey)).toEqual([
    ["platform-organizations", "身份甲"],
  ]);
});
