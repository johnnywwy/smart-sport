import assert from "node:assert/strict";
import test from "node:test";
import {
  assignmentMutationExamples,
  batchSetAssignmentsResultSchema,
  batchSetAssignmentsSchema,
  copyAssignmentsFromLastYearSchema,
  copyAssignmentsResultSchema,
} from "../dist/index.js";

test("任课批量设置拒绝教学班班主任与同班同科目重复", () => {
  assert.ok(
    batchSetAssignmentsSchema.safeParse(assignmentMutationExamples.batchSet)
      .success,
  );
  assert.ok(
    batchSetAssignmentsSchema.safeParse({
      teacherId: "01900000-0000-7000-8000-000000000001",
      items: [],
    }).success,
  );
  assert.equal(
    batchSetAssignmentsSchema.safeParse({
      teacherId: "01900000-0000-7000-8000-000000000001",
      items: [
        {
          classKind: "teaching",
          classId: "01900000-0000-7000-8000-000000000005",
          subject: "pe",
          isHead: true,
        },
      ],
    }).success,
    false,
  );
  assert.equal(
    batchSetAssignmentsSchema.safeParse({
      teacherId: "01900000-0000-7000-8000-000000000001",
      items: [
        {
          classKind: "admin",
          classId: "01900000-0000-7000-8000-000000000003",
          subject: "pe",
          isHead: true,
        },
        {
          classKind: "admin",
          classId: "01900000-0000-7000-8000-000000000003",
          subject: "pe",
          isHead: false,
        },
      ],
    }).success,
    false,
  );
});

test("任课写入与复制上学年结果契约严格校验", () => {
  assert.ok(
    batchSetAssignmentsResultSchema.safeParse({
      teacherId: "01900000-0000-7000-8000-000000000001",
      createdCount: 2,
      updatedCount: 1,
      deletedCount: 0,
    }).success,
  );
  assert.ok(copyAssignmentsFromLastYearSchema.safeParse({}).success);
  assert.ok(
    copyAssignmentsResultSchema.safeParse({
      sourceAcademicYearId: "01900000-0000-7000-8000-000000000004",
      targetAcademicYearId: "01900000-0000-7000-8000-000000000006",
      copiedCount: 3,
      skippedCount: 1,
    }).success,
  );
});
