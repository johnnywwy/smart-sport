import {
  apiResponseSchema,
  featureToggleListSchema,
  featureToggleSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
beforeAll(async () => {
  f = await roleManagementFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

it("功能开关全局关闭隐藏菜单并拦截接口，组织级开启可覆盖恢复", async () => {
  const company = await f.seed("company", "company-super-admin");
  const payload = {
    scope: "global",
    appCode: "system",
    featureCode: "dict",
    enabled: false,
  };
  const setRes = await f.request(
    "/feature-toggles",
    "POST",
    payload,
    company.token,
    v7(),
  );
  expect(setRes.status, await setRes.clone().text()).toBe(200);
  const toggle = successResponseSchema(featureToggleSchema).parse(
    await setRes.json(),
  ).data;
  expect(toggle.enabled).toBe(false);

  // 全局关闭后字典接口 13007，开关管理本身仍可用
  const dictRes = await f.request(
    "/dict-types",
    "GET",
    undefined,
    company.token,
  );
  expect(dictRes.status).toBe(403);
  expect(apiResponseSchema.parse(await dictRes.json()).code).toBe(13007);
  const listRes = await f.request(
    "/feature-toggles",
    "GET",
    undefined,
    company.token,
  );
  expect(listRes.status).toBe(200);
  const list = successResponseSchema(featureToggleListSchema).parse(
    await listRes.json(),
  ).data;
  expect(list.items.some((i) => i.id === toggle.id)).toBe(true);

  // 导航菜单不再包含字典
  const menus = (await (
    await f.request(
      "/menus/current?app=system&client=admin",
      "GET",
      undefined,
      company.token,
    )
  ).json()) as { data?: { key?: string }[] };
  const keys = JSON.stringify(menus.data ?? []);
  expect(keys).not.toContain('"dict"');

  // 不能关闭开关管理本身
  const selfRes = await f.request(
    "/feature-toggles",
    "POST",
    {
      scope: "global",
      appCode: "system",
      featureCode: "feature-toggle",
      enabled: false,
    },
    company.token,
    v7(),
  );
  expect(selfRes.status).toBe(400);

  // 组织级开启覆盖全局关闭
  const orgSet = await f.request(
    "/feature-toggles",
    "POST",
    {
      scope: "org",
      targetId: company.orgId,
      appCode: "system",
      featureCode: "dict",
      enabled: true,
    },
    company.token,
    v7(),
  );
  expect(orgSet.status, await orgSet.clone().text()).toBe(200);
  const dictAfter = await f.request(
    "/dict-types",
    "GET",
    undefined,
    company.token,
  );
  expect(dictAfter.status).toBe(200);

  // 删除组织行恢复全局关闭；版本冲突 90002
  const orgToggle = successResponseSchema(featureToggleSchema).parse(
    await orgSet.json(),
  ).data;
  const badDel = await f.request(
    `/feature-toggles/${orgToggle.id}`,
    "DELETE",
    { version: 99 },
    company.token,
    v7(),
  );
  expect(badDel.status).toBe(409);
  const delRes = await f.request(
    `/feature-toggles/${orgToggle.id}`,
    "DELETE",
    { version: orgToggle.version },
    company.token,
    v7(),
  );
  expect(delRes.status, await delRes.clone().text()).toBe(200);
  const dictFinal = await f.request(
    "/dict-types",
    "GET",
    undefined,
    company.token,
  );
  expect(dictFinal.status).toBe(403);
});
