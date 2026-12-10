import {
  availableAppsSchema,
  availableModulesSchema,
  currentMenusSchema,
  moduleMenusSchema,
  moduleNavigationExamples,
  navigationExamples,
  successResponseSchema,
} from "@smart-sport/contracts";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createNavigationMocks } from "./navigation";

const origin = "http://smart-sport.test";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() =>
  server.resetHandlers(
    ...createNavigationMocks(origin).map(({ handler }) => handler),
  ),
);
afterAll(() => server.close());

describe("按契约模拟导航只读接口", () => {
  it("可用应用响应通过契约校验并带 Mock 标记", async () => {
    const response = await fetch(`${origin}/api/v1/apps/available`);
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Mock-Response")).toBe("true");
    const data = successResponseSchema(availableAppsSchema).parse(
      await response.json(),
    ).data;
    expect(data).toEqual(navigationExamples.apps);
  });

  it("可用模块响应通过契约校验", async () => {
    const response = await fetch(`${origin}/api/v1/modules/available`);
    const data = successResponseSchema(availableModulesSchema).parse(
      await response.json(),
    ).data;
    expect(data).toEqual(moduleNavigationExamples.modules);
  });

  it("按 module 查询返回模块菜单分组", async () => {
    const response = await fetch(`${origin}/api/v1/menus/current?module=base`);
    const data = successResponseSchema(moduleMenusSchema).parse(
      await response.json(),
    ).data;
    expect(data).toEqual(moduleNavigationExamples.menus);
  });

  it("按 app 查询返回应用菜单树", async () => {
    const response = await fetch(`${origin}/api/v1/menus/current?app=ops`);
    const data = successResponseSchema(currentMenusSchema).parse(
      await response.json(),
    ).data;
    expect(data).toEqual(navigationExamples.menus);
  });

  it("同时指定 module 与 app 或都不指定均返回校验失败", async () => {
    for (const suffix of ["?module=base&app=ops", ""]) {
      const response = await fetch(`${origin}/api/v1/menus/current${suffix}`);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 90001 });
    }
  });
});
