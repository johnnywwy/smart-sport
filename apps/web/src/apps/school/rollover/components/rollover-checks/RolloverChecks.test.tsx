import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { buildRolloverChecks } from "../../rollover-state";
import { RolloverChecks } from "./RolloverChecks";

it("预检查列表展示级别徽标与处理入口", () => {
  const items = buildRolloverChecks({
    targetAcademicYearId: "year-2",
    targetAcademicYearName: "2027-2028 学年",
    checks: {
      unassignedStudents: 2,
      pendingTransfers: 1,
      classesWithoutTeacher: 3,
    },
  });
  const html = renderToStaticMarkup(
    <RolloverChecks items={items} onNavigate={() => {}} />,
  );
  expect(html).toContain("通过");
  expect(html).toContain("建议先处理");
  expect(html).toContain("不影响升级");
  expect(html).toContain("去分班");
  expect(html).toContain("去处理");
  expect(html).toContain("2 名学生还没有分班");
});
