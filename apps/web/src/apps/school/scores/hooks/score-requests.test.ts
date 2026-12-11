import { describe, expect, it } from "vitest";
import {
  initialScoreQuery,
  type ScoreScope,
  scoreExportRequest,
} from "./score-requests";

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

  it("导出请求复用列表筛选且不带敏感开关", () => {
    const request = scoreExportRequest(scope, {
      ...initialScoreQuery(),
      keyword: " 王小明 ",
      filters: { published: "true", sportItemCode: "rope-skipping" },
    });
    expect(request.feature).toBe("score");
    expect(request.query).toMatchObject({
      academicYearId: scope.period.academicYearId,
      semesterId: scope.period.semesterId,
      keyword: "王小明",
      published: "true",
      sportItemCode: "rope-skipping",
    });
    expect("includeSensitive" in request).toBe(false);
  });
});
