import { expect, it } from "vitest";
import {
  buildRolloverChecks,
  countAdviseChecks,
  defaultRolloverOptions,
  rolloverStepSummaries,
  rolloverTotalsText,
} from "./rollover-state";

it("预检查按真实计数生成级别与处理入口", () => {
  const items = buildRolloverChecks({
    targetAcademicYearId: "year-2",
    targetAcademicYearName: "2027-2028 学年",
    checks: {
      unassignedStudents: 2,
      pendingTransfers: 1,
      classesWithoutTeacher: 3,
    },
  });
  expect(items.map((item) => item.level)).toEqual([
    "pass",
    "advise",
    "advise",
    "info",
  ]);
  expect(items[1]?.label).toBe("2 名学生还没有分班");
  expect(items[1]?.action).toEqual({ label: "去分班", to: "/m/base/classes" });
  expect(items[3]?.label).toBe("3 个班级没有安排体育教师");
  expect(
    countAdviseChecks({
      unassignedStudents: 2,
      pendingTransfers: 1,
      classesWithoutTeacher: 3,
    }),
  ).toBe(2);
});

it("缺少目标学年时给出建议先处理，不阻断展示", () => {
  const items = buildRolloverChecks({
    targetAcademicYearId: null,
    targetAcademicYearName: null,
    checks: {
      unassignedStudents: 0,
      pendingTransfers: 0,
      classesWithoutTeacher: 0,
    },
  });
  expect(items[0]?.level).toBe("advise");
  expect(items[0]?.detail).toContain("学年学期");
});

it("概览步骤摘要在有预览时用真实人数，无预览时退回静态说明", () => {
  const checks = {
    unassignedStudents: 0,
    pendingTransfers: 2,
    classesWithoutTeacher: 0,
  };
  const withPreview = rolloverStepSummaries(checks, {
    currentAcademicYearId: "y1",
    targetAcademicYearId: "y2",
    targetAcademicYearName: "2027-2028 学年",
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
    checks,
  });
  expect(withPreview[0]).toBe("有 1 项需要留意");
  expect(withPreview[1]).toContain("1,075");
  expect(withPreview[2]).toContain("208");
  const withoutPreview = rolloverStepSummaries(checks, undefined);
  expect(withoutPreview[1]).toBe("预览各年级去向");
});

it("默认选项为跟班走且只办毕业，统计文案带千分位", () => {
  expect(defaultRolloverOptions()).toEqual({
    retained: [],
    graduation: "graduate",
    assignments: "follow",
  });
  expect(
    rolloverTotalsText({
      promoting: 1075,
      graduating: 208,
      retained: 3,
      suspended: 1,
      assignments: 20,
      emptyClasses: 4,
    }),
  ).toBe("1,075 人升年级，208 人毕业，3 人留在原年级。");
});
