import { expect, it } from "vitest";
import {
  agentGrantCreateFormSchema,
  agentGrantPermissionSummary,
  formatShanghaiDate,
} from "./agent-grant-state";

const agentId = "0193a000-0000-7000-8000-0000000000bb";

it("可委派动作按菜单分组汇总", () => {
  expect(
    agentGrantPermissionSummary([
      "school:class:view",
      "school:class:update",
      "school:student:view",
    ]),
  ).toBe("班级管理：查看、编辑；学生管理：查看");
  expect(agentGrantPermissionSummary([])).toBe("暂无授权动作");
});

it("到期日按上海时区换算，避免差一天", () => {
  expect(formatShanghaiDate("2027-08-30T16:00:00.000Z")).toBe("2027-08-31");
});

it("授权必填代理商、到期日与至少一项动作", () => {
  const schema = agentGrantCreateFormSchema();
  const parsed = schema.safeParse({
    agentId,
    validTo: "2027-08-31",
    permissions: ["school:class:view"],
  });
  expect(parsed.success).toBe(true);
  if (parsed.success) {
    expect(parsed.data.validTo).toBe("2027-08-31T00:00:00+08:00");
    expect(parsed.data.version).toBe(0);
  }
  expect(
    schema.safeParse({
      agentId,
      validTo: "",
      permissions: ["school:class:view"],
    }).success,
  ).toBe(false);
  expect(
    schema.safeParse({ agentId, validTo: "2027-08-31", permissions: [] })
      .success,
  ).toBe(false);
  expect(
    schema.safeParse({
      agentId,
      validTo: "2027-08-31",
      permissions: ["school:class:delete"],
    }).success,
  ).toBe(false);
});
