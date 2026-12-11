import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../api/client", () => ({ apiClient: { request } }));

import { portalKpisOptions } from "./portal-requests";

beforeEach(() => request.mockReset());

it("工作台指标按身份与模块隔离并请求真实接口", async () => {
  request.mockResolvedValue({
    module: "base",
    items: [{ key: "schools", label: "负责学校", value: 3 }],
  });
  const client = new QueryClient();
  await client.fetchQuery(
    portalKpisOptions({ identityId: "actor", module: "base" }),
  );
  expect(request.mock.calls[0]?.[0]).toBe("/api/v1/portal/kpis?module=base");
  expect(
    portalKpisOptions({ identityId: "actor", module: "base" }).queryKey,
  ).not.toEqual(
    portalKpisOptions({ identityId: "other", module: "base" }).queryKey,
  );
  expect(
    portalKpisOptions({ identityId: "actor", module: "base" }).queryKey,
  ).not.toEqual(
    portalKpisOptions({ identityId: "actor", module: "platform-admin" })
      .queryKey,
  );
});
