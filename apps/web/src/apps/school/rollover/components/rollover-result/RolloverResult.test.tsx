import type { RolloverView } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import { RolloverResult } from "./RolloverResult";

function view(overrides: Partial<RolloverView> = {}): RolloverView {
  return {
    currentAcademicYearId: "year-1",
    currentAcademicYearName: "2026-2027学年",
    targetAcademicYearId: "year-2",
    targetAcademicYearName: "2027-2028学年",
    rollover: {
      id: "rollover-1",
      schoolId: "school-1",
      academicYearId: "year-2",
      academicYearName: "2027-2028学年",
      status: "done",
      options: { retained: [], graduation: "graduate", assignments: "follow" },
      summary: {
        promoting: 1075,
        graduating: 208,
        retained: 3,
        suspended: 1,
        assignments: 20,
        emptyClasses: 4,
      },
      taskId: "task-1",
      undoDeadline: "2026-12-10T00:00:00.000Z",
      confirmedAt: "2026-12-03T00:00:00.000Z",
      failureReason: null,
      version: 0,
      allowedActions: ["run", "undo"],
    },
    checks: {
      unassignedStudents: 0,
      pendingTransfers: 0,
      classesWithoutTeacher: 0,
    },
    ...overrides,
  };
}

it("完成页展示升级结果、后续待办与撤回入口", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <RolloverResult view={view()} onUndo={() => {}} />
    </MemoryRouter>,
  );
  expect(html).toContain("已升到 2027-2028学年");
  expect(html).toContain("1,075 人升年级，208 人毕业，3 人留在原年级。");
  expect(html).toContain("导入一年级新生");
  expect(html).toContain("撤回这次升级");
  expect(html).toContain("2026-12-10");
});

it("撤回窗口外禁用撤回按钮", () => {
  const data = view();
  const rollover = data.rollover;
  if (!rollover) throw new Error("测试数据缺少切换记录");
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <RolloverResult
        view={{ ...data, rollover: { ...rollover, allowedActions: ["run"] } }}
        onUndo={() => {}}
      />
    </MemoryRouter>,
  );
  expect(html).toContain("disabled");
});
