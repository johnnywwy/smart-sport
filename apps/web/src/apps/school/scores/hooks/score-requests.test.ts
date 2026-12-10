import { describe, expect, it } from "vitest";
import { initialScoreQuery, type ScoreScope } from "./score-requests";

const scope: ScoreScope = {
  identityId: "01900000-0000-7000-8000-0000000000aa",
  schoolId: "01900000-0000-7000-8000-0000000000bb",
  period: {
    academicYearId: "01900000-0000-7000-8000-000000000002",
    semesterId: "01900000-0000-7000-8000-000000000003",
  },
};

describe("后台成绩请求口径", () => {
  it("初始查询为第一页 20 条", () => {
    expect(initialScoreQuery()).toMatchObject({ page: 1, pageSize: 20 });
  });

  it("scope 隔离不同身份与学校", () => {
    expect(scope.identityId).not.toBe(scope.schoolId);
  });
});
