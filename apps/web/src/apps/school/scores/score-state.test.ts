import { describe, expect, it } from "vitest";
import {
  createScoreRecordFormSchema,
  parseSegments,
  scoreLevelLabel,
} from "./score-state";

describe("后台成绩表单口径", () => {
  it("等级中文标签与得分区间一致", () => {
    expect(scoreLevelLabel("excellent")).toBe("优秀");
    expect(scoreLevelLabel(null)).toBe("—");
  });

  it("标准区间草稿转契约区间：空串为无界", () => {
    expect(
      parseSegments([
        { minRaw: "", maxRaw: "60", score: "40" },
        { minRaw: "60", maxRaw: "", score: "90" },
      ]),
    ).toEqual([
      { minRaw: null, maxRaw: 60, score: 40 },
      { minRaw: 60, maxRaw: null, score: 90 },
    ]);
  });

  it("录入契约要求负原始值失败", () => {
    const result = createScoreRecordFormSchema().safeParse({
      studentId: "01900000-0000-7000-8000-000000000001",
      academicYearId: "01900000-0000-7000-8000-000000000002",
      semesterId: "01900000-0000-7000-8000-000000000003",
      sportItemCode: "rope-skipping",
      rawValue: -1,
    });
    expect(result.success).toBe(false);
  });
});
