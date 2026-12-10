import { describe, expect, it } from "vitest";
import { filterMobileIdentities } from "./mobile-auth-requests";

const item = (type: string, id: string) => ({
  id,
  type: type as never,
  typeName: type,
  orgId: "org-1",
  orgName: "示例学校",
  departmentName: null,
  title: null,
  roleIds: [],
  lastUsed: false,
  available: true,
  unavailableReason: null,
});

describe("filterMobileIdentities", () => {
  it("只保留教师、学生、家长三类身份", () => {
    const list = filterMobileIdentities({
      groups: [
        {
          type: "company",
          typeName: "公司",
          items: [item("company", "c1")],
        },
        {
          type: "school",
          typeName: "学校",
          items: [item("school", "s1"), item("teacher", "t1")],
        },
        {
          type: "school",
          typeName: "学生",
          items: [item("student", "st1")],
        },
      ],
      total: 4,
      availableCount: 4,
    });
    expect(list.total).toBe(2);
    expect(list.groups.map((g) => g.items.map((i) => i.type))).toEqual([
      ["teacher"],
      ["student"],
    ]);
  });
});
