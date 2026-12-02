import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import { defaultRolloverOptions } from "../rollover-state";
import {
  refreshRollover,
  rolloverKey,
  rolloverPreviewOptions,
  rolloverViewOptions,
  runRollover,
  undoRollover,
} from "./rollover-requests";

const scope = { identityId: "actor", schoolId: "school-1" };

beforeEach(() => request.mockReset());

it("状态查询按身份学校隔离缓存", async () => {
  request.mockResolvedValue({});
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await client.fetchQuery(rolloverViewOptions(scope));
  expect(request.mock.calls[0]?.[0]).toContain(
    "/api/v1/schools/school-1/rollover",
  );
  expect(
    rolloverViewOptions({ ...scope, identityId: "other" }).queryKey,
  ).not.toEqual(rolloverViewOptions(scope).queryKey);
  expect(rolloverKey(scope)[1]).toBe("actor");
  client.clear();
});

it("预览用 POST 提交完整选项", async () => {
  request.mockResolvedValue({});
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await client.fetchQuery(
    rolloverPreviewOptions(scope, defaultRolloverOptions()),
  );
  expect(request.mock.calls[0]?.[0]).toContain(
    "/api/v1/schools/school-1/rollover/preview",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    body: {
      options: { retained: [], graduation: "graduate", assignments: "follow" },
    },
  });
  client.clear();
});

it("升级与撤回显式携带幂等键、取消信号与版本", async () => {
  request.mockResolvedValue({});
  const controller = new AbortController();
  await runRollover(
    scope,
    {
      options: { retained: [], graduation: "graduate", assignments: "follow" },
    },
    { idempotencyKey: "run-key", signal: controller.signal },
  );
  expect(request.mock.calls[0]?.[0]).toContain(
    "/api/v1/schools/school-1/rollover/run",
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "POST",
    idempotencyKey: "run-key",
    body: {
      options: { retained: [], graduation: "graduate", assignments: "follow" },
    },
  });

  await undoRollover(
    scope,
    { version: 3 },
    { idempotencyKey: "undo-key", signal: controller.signal },
  );
  expect(request.mock.calls[1]?.[0]).toContain(
    "/api/v1/schools/school-1/rollover/undo",
  );
  expect(request.mock.calls[1]?.[2]).toMatchObject({
    method: "POST",
    idempotencyKey: "undo-key",
    body: { version: 3 },
  });
});

it("刷新状态只标记过期并按需刷新状态查询", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  request.mockResolvedValueOnce({});
  await client.fetchQuery(rolloverViewOptions(scope));
  expect(request).toHaveBeenCalledTimes(1);
  await refreshRollover(client, scope);
  expect(request).toHaveBeenCalledTimes(1);
  client.clear();
});
