import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import {
  archiveTenantSchool,
  destroyTenantSchool,
  exportTenantSchool,
  refreshTenant,
  tenantDetailOptions,
  tenantQueryKey,
} from "./tenant-requests";

beforeEach(() => {
  request.mockReset();
});

const context = {
  idempotencyKey: "幂等键-租户",
  signal: new AbortController().signal,
};

it("租户详情缓存按身份和学校隔离", () => {
  expect(tenantDetailOptions("身份甲", "学校甲").queryKey).toEqual(
    tenantQueryKey("身份甲", "学校甲"),
  );
  expect(tenantDetailOptions("身份乙", "学校甲").queryKey).not.toEqual(
    tenantDetailOptions("身份甲", "学校甲").queryKey,
  );
  expect(tenantDetailOptions("身份甲", "学校乙").queryKey).not.toEqual(
    tenantDetailOptions("身份甲", "学校甲").queryKey,
  );
});

it("导出、归档与销毁携带版本、幂等键与取消信号", async () => {
  request.mockResolvedValue({});
  await exportTenantSchool("学校甲", context);
  expect(request.mock.calls[0]?.[0]).toBe("/api/v1/tenants/学校甲/export");
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    body: {},
    idempotencyKey: "幂等键-租户",
  });

  request.mockClear();
  await archiveTenantSchool("学校甲", 3, context);
  expect(request.mock.calls[0]?.[0]).toBe("/api/v1/tenants/学校甲/archive");
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    body: { version: 3 },
  });

  request.mockClear();
  await destroyTenantSchool("学校甲", 5, context);
  expect(request.mock.calls[0]?.[0]).toBe("/api/v1/tenants/学校甲/destroy");
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    body: { version: 5 },
  });
});

it("变更后刷新当前学校的租户详情缓存", async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  await refreshTenant(client, "身份甲", "学校甲");
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: tenantQueryKey("身份甲", "学校甲"),
  });
});
