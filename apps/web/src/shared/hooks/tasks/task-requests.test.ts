import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../api/client", () => ({ apiClient: { request } }));

import { cancelTask, loadTaskFileUrl, taskListOptions } from "./task-requests";

beforeEach(() => request.mockReset());

it("任务列表按身份、分页与状态隔离缓存并只看本人任务", async () => {
  request.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
    activeCount: 0,
  });
  const client = new QueryClient();
  await client.fetchQuery(
    taskListOptions({ identityId: "actor", page: 1, pageSize: 10 }),
  );
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/tasks?mine=true&page=1&pageSize=10",
  );
  await client.fetchQuery(
    taskListOptions({
      identityId: "actor",
      page: 2,
      pageSize: 10,
      status: "active",
    }),
  );
  expect(request.mock.calls[1]?.[0]).toContain("status=active");
  expect(
    taskListOptions({ identityId: "actor", page: 1, pageSize: 10 }).queryKey,
  ).not.toEqual(
    taskListOptions({ identityId: "other", page: 1, pageSize: 10 }).queryKey,
  );
});

it("取消任务带版本，结果文件按学校归属换取签名链接", async () => {
  request.mockResolvedValue({});
  await cancelTask("01900000-0000-7000-8000-000000000001", 3);
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/tasks/01900000-0000-7000-8000-000000000001/cancel",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    body: { version: 3 },
  });

  await loadTaskFileUrl(
    "01900000-0000-7000-8000-000000000002",
    "01900000-0000-7000-8000-000000000003",
  );
  expect(request.mock.calls[1]?.[0]).toContain("/schools/01900000");
  await loadTaskFileUrl(null, "01900000-0000-7000-8000-000000000003");
  expect(request.mock.calls[2]?.[0]).toBe(
    "/api/v1/files/01900000-0000-7000-8000-000000000003/url",
  );
});
