import assert from "node:assert/strict";
import { test } from "node:test";
import {
  rolloverOptionsSchema,
  rolloverPreviewSchema,
  rolloverRunSchema,
  rolloverSchema,
  rolloverUndoSchema,
  rolloverViewSchema,
} from "../dist/index.js";

const id = "0193a000-0000-7000-8000-000000000001";
const studentId = "0193a000-0000-7000-8000-000000000002";

test("学年切换选项带默认值并拒绝未知原因", () => {
  assert.deepEqual(rolloverOptionsSchema.parse({}), {
    retained: [],
    graduation: "graduate",
    assignments: "follow",
  });
  assert.deepEqual(
    rolloverOptionsSchema.parse({
      retained: [{ studentId, reason: "repeat" }],
      graduation: "transfer",
      assignments: "clear",
    }).retained,
    [{ studentId, reason: "repeat" }],
  );
  assert.equal(
    rolloverOptionsSchema.safeParse({
      retained: [{ studentId, reason: "unknown" }],
    }).success,
    false,
  );
});

test("学年切换预览与执行契约校验必填字段", () => {
  assert.equal(rolloverRunSchema.safeParse({ options: {} }).success, true);
  assert.equal(rolloverUndoSchema.safeParse({ version: 0 }).success, true);
  assert.equal(rolloverUndoSchema.safeParse({}).success, false);
});

test("预览与状态视图解析合法数据", () => {
  const totals = {
    promoting: 10,
    graduating: 2,
    retained: 1,
    suspended: 0,
    assignments: 3,
    emptyClasses: 2,
  };
  const preview = rolloverPreviewSchema.parse({
    currentAcademicYearId: id,
    targetAcademicYearId: null,
    targetAcademicYearName: null,
    grades: [
      {
        stage: 1,
        entryYear: 2026,
        grade: "一年级",
        nextGrade: "二年级",
        promoting: 10,
        graduating: 0,
      },
    ],
    retained: [
      {
        studentId,
        name: "张小明",
        className: "一年级(1)班",
        reason: "repeat",
      },
    ],
    emptyClasses: [
      { stage: 1, entryYear: 2027, classNo: 1, name: "一年级(1)班" },
    ],
    totals,
    checks: {
      unassignedStudents: 0,
      classesWithoutTeacher: 1,
      pendingTransfers: 2,
    },
  });
  assert.equal(preview.totals.promoting, 10);

  const view = rolloverViewSchema.parse({
    currentAcademicYearId: id,
    currentAcademicYearName: "2026-2027学年",
    targetAcademicYearId: null,
    targetAcademicYearName: null,
    rollover: {
      id: null,
      schoolId: id,
      academicYearId: null,
      academicYearName: null,
      status: "pending",
      options: {},
      summary: null,
      taskId: null,
      undoDeadline: null,
      confirmedAt: null,
      failureReason: null,
      version: 0,
      allowedActions: ["run"],
    },
    checks: {
      unassignedStudents: 0,
      classesWithoutTeacher: 0,
      pendingTransfers: 0,
    },
  });
  assert.equal(view.rollover.status, "pending");
  assert.equal(
    rolloverSchema.safeParse({ ...view.rollover, status: "unknown" }).success,
    false,
  );
});
