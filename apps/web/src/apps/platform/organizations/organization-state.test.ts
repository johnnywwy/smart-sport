import { expect, it } from "vitest";
import {
  initialOrganizationQuery,
  organizationFormSchema,
  organizationPermissions,
  organizationQueryString,
} from "./organization-state";

it("机构列表查询串只带真实筛选条件，其他类型不落到接口", () => {
  expect(organizationQueryString(initialOrganizationQuery)).toBe(
    "page=1&pageSize=20",
  );
  expect(
    organizationQueryString({
      ...initialOrganizationQuery,
      page: 3,
      keyword: "杭州",
      filters: { type: "agent", regionCode: "330100" },
    }),
  ).toBe(
    "page=3&pageSize=20&keyword=%E6%9D%AD%E5%B7%9E&type=agent&regionCode=330100",
  );
  expect(
    organizationQueryString({
      ...initialOrganizationQuery,
      filters: { type: "school" },
    }),
  ).toBe("page=1&pageSize=20");
});

it("机构能力映射为真实权限，缺省不授予任何写权限", () => {
  expect(organizationPermissions()).toEqual([]);
  expect(organizationPermissions({ allowedActions: [] })).toEqual([]);
  expect(
    organizationPermissions({ allowedActions: ["create", "update"] }),
  ).toEqual(["platform:org:create", "platform:org:update"]);
});

it("新增按类型判别：教育局必填区划、代理商可留空", () => {
  const create = organizationFormSchema(false);
  expect(
    create.safeParse({ type: "bureau", name: "杭州市教育局" }).success,
  ).toBe(false);
  expect(
    create.safeParse({
      type: "bureau",
      name: "杭州市教育局",
      regionCode: "330100",
    }).success,
  ).toBe(true);
  const agent = create.safeParse({ type: "agent", name: "测试代理商" });
  expect(agent.success).toBe(true);
  if (agent.success && agent.data.type === "agent")
    expect(agent.data.regionCode ?? null).toBeNull();
  expect(create.safeParse({ type: "school", name: "测试学校" }).success).toBe(
    false,
  );
});

it("编辑沿用更新契约并要求版本，区划可以清空", () => {
  const update = organizationFormSchema(true);
  expect(
    update.safeParse({
      name: "杭州市教育局",
      regionCode: "330100",
      version: 2,
    }).success,
  ).toBe(true);
  expect(
    update.safeParse({ name: "杭州市教育局", regionCode: null, version: 2 })
      .success,
  ).toBe(true);
  expect(
    update.safeParse({ name: "杭州市教育局", regionCode: "330100" }).success,
  ).toBe(false);
});
