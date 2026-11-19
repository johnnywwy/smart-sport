import assert from "node:assert/strict";
import test from "node:test";
import {
  apiErrors,
  classMutationResultSchema,
  createClassExample,
  createClassSchema,
  deleteClassSchema,
  updateClassSchema,
} from "../dist/index.js";

test("行政班写入示例、默认值与版本结果契约有效", () => {
  assert.deepEqual(
    createClassSchema.parse({ stage: 2, entryYear: 2026, classNo: 1 }),
    createClassExample,
  );
  assert.ok(
    updateClassSchema.safeParse({ ...createClassExample, version: 0 }).success,
  );
  assert.ok(deleteClassSchema.safeParse({ version: 0 }).success);
  assert.ok(
    classMutationResultSchema.safeParse({
      id: "01946000-0000-7000-8000-000000000001",
      version: 1,
    }).success,
  );
  assert.equal(apiErrors[20101].status, 409);
  assert.equal(apiErrors[20102].status, 409);
});
test("拒绝非法学段班号、客户端归属、缺版本和大学院系不完整", () => {
  for (const override of [
    { stage: 0 },
    { entryYear: 9999 },
    { classNo: 0 },
    { classNo: 1.5 },
    { classNo: 2147483648 },
    { name: " " },
    { name: "字".repeat(101) },
    { schoolId: "伪造" },
    { stage: 4 },
    { majorId: "01946000-0000-7000-8000-000000000001" },
  ])
    assert.equal(
      createClassSchema.safeParse({ ...createClassExample, ...override })
        .success,
      false,
    );
  assert.equal(updateClassSchema.safeParse(createClassExample).success, false);
  assert.equal(deleteClassSchema.safeParse({ version: -1 }).success, false);
  assert.equal(
    deleteClassSchema.safeParse({ version: 0, force: true }).success,
    false,
  );
  assert.ok(
    createClassSchema.safeParse({
      ...createClassExample,
      stage: 4,
      collegeId: "01946000-0000-7000-8000-000000000001",
      majorId: "01946000-0000-7000-8000-000000000002",
    }).success,
  );
});
