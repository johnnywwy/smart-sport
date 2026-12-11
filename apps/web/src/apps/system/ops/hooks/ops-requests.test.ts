import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({
  apiClient: { request },
}));

import {
  opsFailedTasksOptions,
  opsOverviewOptions,
  opsQueryKey,
  opsQueueFailuresOptions,
  opsTenantMigrationsOptions,
  refreshOps,
  retryQueueFailure,
  retryTenantMigration,
} from "./ops-requests";

beforeEach(() => {
  request.mockReset();
});

const context = {
  idempotencyKey: "idem-ops",
  signal: new AbortController().signal,
};

it("四块查询按身份隔离且走真实接口", async () => {
  const client = new QueryClient();
  request.mockResolvedValue({});
  await client.fetchQuery(opsOverviewOptions("id-alpha"));
  await client.fetchQuery(opsQueueFailuresOptions("id-alpha"));
  await client.fetchQuery(opsTenantMigrationsOptions("id-alpha"));
  await client.fetchQuery(opsFailedTasksOptions("id-alpha"));
  expect(request.mock.calls.map((call) => call[0])).toEqual([
    "/api/v1/ops/overview",
    "/api/v1/ops/queue-failures",
    "/api/v1/ops/tenant-migrations",
    "/api/v1/ops/failed-tasks",
  ]);
  expect(opsOverviewOptions("id-beta").queryKey).not.toEqual(
    opsOverviewOptions("id-alpha").queryKey,
  );
});

it("死信重置与迁移重试携带版本和幂等键", async () => {
  request.mockResolvedValue({});
  await retryQueueFailure("default", "event-alpha", context);
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/ops/queue-failures/default/event-alpha/retry",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    idempotencyKey: "idem-ops",
  });

  request.mockClear();
  await retryTenantMigration("school-alpha", 4, context);
  expect(request.mock.calls[0]?.[0]).toBe(
    "/api/v1/ops/tenant-migrations/school-alpha/retry",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    body: { version: 4 },
  });
});

it("变更后刷新运维面板全部缓存", async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  await refreshOps(client, "id-alpha");
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: opsQueryKey("id-alpha"),
  });
});
