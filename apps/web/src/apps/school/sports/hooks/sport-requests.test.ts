import { describe, expect, it } from "vitest";
import {
  fromShanghaiLocalInput,
  sportTaskCreateSchema,
  sportTaskUpdateSchema,
  toShanghaiLocalInput,
} from "../sport-state";

describe("后台运动任务表单口径", () => {
  it("上海本地截止输入与 ISO 互转", () => {
    expect(toShanghaiLocalInput("2026-12-11T02:00:00.000Z")).toBe(
      "2026-12-11T10:00",
    );
    expect(fromShanghaiLocalInput("2026-12-11T10:00")).toBe(
      "2026-12-11T02:00:00.000Z",
    );
  });

  it("创建校验复用契约：无目标班级失败", () => {
    const result = sportTaskCreateSchema().safeParse({
      academicYearId: "01900000-0000-7000-8000-000000000004",
      semesterId: "01900000-0000-7000-8000-000000000005",
      sportItemCode: "rope-skipping",
      requirementType: "count",
      requirementValue: 100,
      deadline: "2099-01-01T10:00",
      targets: [],
    });
    expect(result.success).toBe(false);
  });

  it("更新校验要求至少改一项", () => {
    const result = sportTaskUpdateSchema().safeParse({ version: 1 });
    expect(result.success).toBe(false);
  });
});
