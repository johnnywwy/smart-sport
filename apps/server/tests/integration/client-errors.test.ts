import "reflect-metadata";
import {
  apiResponseSchema,
  clientErrorAcceptedSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
beforeAll(async () => {
  f = await roleManagementFixture(false);
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);

it("未登录可上报、服务端脱敏落库、重复上报去重累加、多余字段拒绝", async () => {
  const body = {
    kind: "render",
    message: "渲染失败 phone 13812345678 token=abc123",
    stack: "Error: boom\n at App",
    route: "/m/base/classes",
    userAgent: "TestBrowser/1.0",
  };
  const first = await fetch(`${f.base}/api/v1/client-errors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(first.status).toBe(202);
  const firstData = successResponseSchema(clientErrorAcceptedSchema).parse(
    await first.json(),
  ).data;
  expect(firstData.deduplicated).toBe(false);

  const stored = (
    await f.pool.query(
      "SELECT message, fingerprint FROM public.client_errors WHERE id=$1",
      [firstData.id],
    )
  ).rows[0];
  expect(stored.message).not.toContain("13812345678");
  expect(stored.message).not.toContain("abc123");

  const second = await fetch(`${f.base}/api/v1/client-errors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, occurredAt: "2026-12-11T00:00:00Z" }),
  });
  expect(second.status).toBe(202);
  const secondData = successResponseSchema(clientErrorAcceptedSchema).parse(
    await second.json(),
  ).data;
  expect(secondData.id).toBe(firstData.id);
  expect(secondData.deduplicated).toBe(true);
  const count = (
    await f.pool.query(
      "SELECT occurrences FROM public.client_errors WHERE id=$1",
      [firstData.id],
    )
  ).rows[0];
  expect(count.occurrences).toBe(2);

  const bad = await fetch(`${f.base}/api/v1/client-errors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, token: "secret" }),
  });
  expect(bad.status).toBe(400);
  expect(apiResponseSchema.parse(await bad.json()).code).toBe(90001);

  // 登录态上报写入身份归属；用夹具的带令牌请求通道。
  const company = await f.seed("company", "company-super-admin");
  const loginRes = await f.request(
    "/client-errors",
    "POST",
    { kind: "window", message: "窗口报错", route: "/m/base" },
    company.token,
  );
  expect(loginRes.status).toBe(202);
  const loginData = successResponseSchema(clientErrorAcceptedSchema).parse(
    await loginRes.json(),
  ).data;
  const owned = (
    await f.pool.query(
      "SELECT identity_id, org_id FROM public.client_errors WHERE id=$1",
      [loginData.id],
    )
  ).rows[0];
  expect(owned.identity_id).toBe(company.identityId);
  expect(owned.org_id).toBe(company.orgId);
});
