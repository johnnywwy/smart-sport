import type { RolloverView } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RolloverOverview } from "./RolloverOverview";

function view(overrides: Partial<RolloverView> = {}): RolloverView {
  return {
    currentAcademicYearId: "year-1",
    currentAcademicYearName: "2026-2027学年",
    targetAcademicYearId: "year-2",
    targetAcademicYearName: "2027-2028学年",
    rollover: null,
    checks: {
      unassignedStudents: 2,
      pendingTransfers: 1,
      classesWithoutTeacher: 0,
    },
    ...overrides,
  };
}

it("有目标学年时展示范围并允许开始升级", () => {
  const html = renderToStaticMarkup(
    <RolloverOverview view={view()} preview={undefined} onStart={() => {}} />,
  );
  expect(html).toContain("2026-2027学年");
  expect(html).toContain("2027-2028学年");
  expect(html).toContain("开始升级");
  expect(html).not.toContain("平台还没有为下一学年建好学年学期");
});

it("缺少目标学年时禁用开始升级并给出提示", () => {
  const html = renderToStaticMarkup(
    <RolloverOverview
      view={view({ targetAcademicYearId: null, targetAcademicYearName: null })}
      preview={undefined}
      onStart={() => {}}
    />,
  );
  expect(html).toContain("平台还没有为下一学年建好学年学期");
  expect(html).toContain("disabled");
});
