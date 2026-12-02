import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RolloverConfirm } from "./RolloverConfirm";

const preview = {
  currentAcademicYearId: "year-1",
  targetAcademicYearId: "year-2",
  targetAcademicYearName: "2027-2028学年",
  grades: [],
  retained: [],
  emptyClasses: [],
  totals: {
    promoting: 1075,
    graduating: 208,
    retained: 3,
    suspended: 1,
    assignments: 20,
    emptyClasses: 4,
  },
  checks: {
    unassignedStudents: 0,
    pendingTransfers: 0,
    classesWithoutTeacher: 0,
  },
};

it("确认页汇总人数、选项与撤回说明", () => {
  const html = renderToStaticMarkup(
    <RolloverConfirm
      targetYearName="2027-2028学年"
      preview={preview}
      options={{
        retained: [{ studentId: "s1", reason: "repeat" }],
        graduation: "graduate",
        assignments: "clear",
      }}
      pending={false}
      onSubmit={() => {}}
    />,
  );
  expect(html).toContain("1,075 人升年级，208 人毕业，3 人留在原年级。");
  expect(html).toContain("全部清空，重新安排");
  expect(html).toContain("只办毕业");
  expect(html).toContain("7 天内可以整体撤回");
  expect(html).toContain("完成");
});
