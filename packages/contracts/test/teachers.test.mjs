import assert from "node:assert/strict";
import test from "node:test";
import { classQueryExample } from "../dist/class-examples.js";
import {
  assignmentExample,
  assignmentListQuerySchema,
  assignmentSchema,
  teacherExample,
  teacherListQuerySchema,
  teacherSchema,
} from "../dist/index.js";

test("教师及任课查询显式日历、标准分页且不接受未知范围", () => {
  assert.equal(
    teacherListQuerySchema.parse({ ...classQueryExample, keyword: " 教师 " })
      .keyword,
    "教师",
  );
  assert.equal(
    assignmentListQuerySchema.parse({
      ...classQueryExample,
      teacherId: teacherExample.id,
      classKind: "teaching",
    }).classKind,
    "teaching",
  );
  for (const extra of [
    { pageSize: 101 },
    { keyword: "字".repeat(101) },
    { scope: "all" },
  ])
    assert.equal(
      teacherListQuerySchema.safeParse({ ...classQueryExample, ...extra })
        .success,
      false,
    );
  assert.equal(
    assignmentListQuerySchema.safeParse({
      ...classQueryExample,
      classKind: "other",
    }).success,
    false,
  );
  assert.equal(teacherListQuerySchema.safeParse({}).success, false);
});
test("教师响应只接受脱敏号码，任课示例不虚构写操作", () => {
  assert.ok(teacherSchema.safeParse(teacherExample).success);
  assert.ok(assignmentSchema.safeParse(assignmentExample).success);
  for (const phone of ["13800000000", "密文", ""])
    assert.equal(
      teacherSchema.safeParse({ ...teacherExample, phone }).success,
      false,
    );
  assert.equal(
    teacherSchema.safeParse({ ...teacherExample, phoneEnc: "不允许输出" })
      .success,
    false,
  );
  assert.deepEqual(assignmentExample.allowedActions, []);
});
