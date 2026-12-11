import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { initialScoreQuery } from "../../hooks/score-requests";
import { ScoreList } from "./ScoreList";

const item = {
  id: "01900000-0000-7000-8000-000000000010",
  studentId: "01900000-0000-7000-8000-000000000011",
  studentNo: "S2026001",
  studentName: "王小明",
  className: "初三（1）班",
  academicYearId: "01900000-0000-7000-8000-000000000002",
  semesterId: "01900000-0000-7000-8000-000000000003",
  sportItemCode: "rope-skipping",
  sportItemName: "跳绳",
  rawValue: 120,
  unit: "次",
  score: 90,
  level: "excellent" as const,
  published: true,
  createdBy: {
    identityId: "01900000-0000-7000-8000-000000000012",
    name: "体育教师",
  },
  createdAt: "2026-12-01T00:00:00.000Z",
  version: 0,
  allowedActions: ["unpublish" as const],
};

function render(canImport: boolean, canExport: boolean) {
  return renderToStaticMarkup(
    <ScoreList
      scopeKey="score-list-test"
      data={{ items: [item], total: 1, page: 1, pageSize: 20 }}
      query={initialScoreQuery()}
      onQueryChange={() => {}}
      canImport={canImport}
      canExport={canExport}
      onOpen={() => {}}
      onImport={() => {}}
      onExport={() => {}}
    />,
  );
}

describe("成绩列表导入导出入口", () => {
  it("无导入导出能力时不显示入口，录入与标准入口保留", () => {
    const html = render(false, false);
    expect(html).toContain("王小明");
    expect(html).toContain("录入成绩");
    expect(html).not.toContain(">导入<");
    expect(html).not.toContain(">导出<");
  });

  it("有能力时显示导入与导出，不占用录入与新建标准动作", () => {
    const html = render(true, true);
    expect(html).toContain("导入");
    expect(html).toContain("导出");
    expect(html).toContain("录入成绩");
    expect(html).toContain("新建评分标准");
  });
});
