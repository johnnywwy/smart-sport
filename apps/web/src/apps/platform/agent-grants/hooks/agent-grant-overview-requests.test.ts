import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import { initialAgentGrantOverviewQuery } from "../agent-grant-overview-state";
import {
  agentGrantOverviewListOptions,
  agentGrantOverviewOptionsOptions,
  createAgentGrantOverviewExport,
  loadAgentGrantOverviewFileUrl,
  refreshAgentGrantOverview,
} from "./agent-grant-overview-requests";

beforeEach(() => {
  request.mockReset();
});

it("总览列表缓存按身份与筛选隔离，并请求真实平台接口", async () => {
  const client = new QueryClient();
  const query = {
    ...initialAgentGrantOverviewQuery(),
    page: 2,
    keyword: "实验",
    filters: { status: "active" },
  };
  const key = agentGrantOverviewListOptions("身份甲", query).queryKey;
  expect(agentGrantOverviewListOptions("身份乙", query).queryKey).not.toEqual(
    key,
  );
  expect(
    agentGrantOverviewListOptions("身份甲", { ...query, page: 3 }).queryKey,
  ).not.toEqual(key);
  expect(agentGrantOverviewOptionsOptions("身份甲").queryKey).not.toEqual(key);

  request.mockResolvedValue({ items: [], total: 0, page: 2, pageSize: 20 });
  await client.fetchQuery(agentGrantOverviewListOptions("身份甲", query));
  expect(String(request.mock.calls[0]?.[0])).toBe(
    "/api/v1/platform/agent-grants?page=2&pageSize=20&keyword=%E5%AE%9E%E9%AA%8C&status=active",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({ notify: false });
});

it("刷新只失效当前身份的总览缓存", async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  await refreshAgentGrantOverview(client, "身份甲");
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ["platform-agent-grants", "身份甲"],
  });
});

it("平台导出登记与产物下载走平台接口", async () => {
  request.mockResolvedValue({ task: { id: "task-1" } });
  await createAgentGrantOverviewExport({
    feature: "agent-grant-overview",
    query: { page: 1, pageSize: 20 },
  });
  expect(String(request.mock.calls[0]?.[0])).toBe(
    "/api/v1/platform/agent-grants/exports",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({ method: "POST" });

  request.mockResolvedValue({
    url: "https://example.invalid/file",
    expiresAt: "2026-01-01T00:00:00.000Z",
  });
  await loadAgentGrantOverviewFileUrl("file-1");
  expect(String(request.mock.calls[1]?.[0])).toBe(
    "/api/v1/platform/files/file-1/url",
  );
  expect(request.mock.calls[1]?.[2]).toMatchObject({ notify: false });
});
