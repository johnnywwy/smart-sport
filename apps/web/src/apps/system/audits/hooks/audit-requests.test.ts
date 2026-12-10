import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import { ApiError } from "../../../../shared/errors/api-error";
import { initialAuditQuery } from "../audit-state";
import { auditOptions, auditTargetOptions } from "./audit-requests";

const targetId = "019aa000-0000-7000-8000-000000000099";
const client0 = new QueryClient();
beforeEach(() => {
  request.mockReset();
});
it("身份和平台/组织范围隔离缓存，请求传递取消信号并使用真实接口", async () => {
  const client = new QueryClient();
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  for (const options of [
    auditOptions("first", "platform", initialAuditQuery),
    auditOptions("first", "organization", initialAuditQuery),
    auditOptions("second", "organization", initialAuditQuery),
  ])
    await client.fetchQuery(options);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[0]?.[0]).toContain("/api/v1/audit-logs?");
  expect(request.mock.calls[0]?.[0]).toContain("scope=platform");
  expect(request.mock.calls[1]?.[0]).toContain("scope=organization");
  for (const call of request.mock.calls) {
    expect(call[2]).toMatchObject({ notify: false });
    expect(call[2].signal).toBeInstanceOf(AbortSignal);
  }
  expect(
    auditOptions("first", "platform", initialAuditQuery).queryKey,
  ).not.toEqual(
    auditOptions("first", "platform", {
      ...initialAuditQuery,
      filters: { action: "auth.login" },
    }).queryKey,
  );
  client.clear();
});
it("撤权403不会重试或复用其他范围缓存，查询失败保留原始错误", async () => {
  const client = new QueryClient();
  const failure = new ApiError(403, 11101);
  request.mockRejectedValue(failure);
  await expect(
    client.fetchQuery(auditOptions("actor", "platform", initialAuditQuery)),
  ).rejects.toBe(failure);
  expect(request).toHaveBeenCalledTimes(1);
  expect(
    client.getQueryData(
      auditOptions("actor", "organization", initialAuditQuery).queryKey,
    ),
  ).toBeUndefined();
  client.clear();
});

it("姓名和组织名称各自参与缓存键，组合条件编码进入请求", async () => {
  const client = new QueryClient();
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  for (const filters of [
    { operatorName: "张三" },
    { operatorName: "李四" },
    { operatorName: "李四", organizationName: "学校%_\\" },
  ])
    await client.fetchQuery(
      auditOptions("actor", "platform", { ...initialAuditQuery, filters }),
    );
  expect(request).toHaveBeenCalledTimes(3);
  const params = new URLSearchParams(request.mock.calls[2]?.[0].split("?")[1]);
  expect(params.get("operatorName")).toBe("李四");
  expect(params.get("organizationName")).toBe("学校%_\\");
  client.clear();
});
it("变更历史按对象查询：升序、当前范围隔离、携带目标编码", async () => {
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100 });
  await client0.fetchQuery(
    auditTargetOptions("actor", "platform", "system_param", targetId),
  );
  const params = new URLSearchParams(request.mock.calls[0]?.[0].split("?")[1]);
  expect(params.get("targetType")).toBe("system_param");
  expect(params.get("targetId")).toBe(targetId);
  expect(params.get("sort")).toBe("createdAt:asc");
  expect(params.get("scope")).toBe("platform");
  expect(
    auditTargetOptions("actor", "platform", "system_param", targetId).queryKey,
  ).not.toEqual(
    auditTargetOptions("actor", "organization", "system_param", targetId)
      .queryKey,
  );
});
