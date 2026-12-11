import assert from "node:assert/strict";
import test from "node:test";
import { classQueryExample } from "../dist/class-examples.js";
import {
  classWorkspaceListQuerySchema,
  classWorkspaceOptionsExample,
  classWorkspaceOptionsSchema,
} from "../dist/index.js";

test("班级院系筛选兼容原查询，保留日历和年级约束", () => {
  const collegeId = classWorkspaceOptionsExample.colleges[0].id;
  assert.ok(classWorkspaceListQuerySchema.safeParse(classQueryExample).success);
  assert.equal(
    classWorkspaceListQuerySchema.parse({
      ...classQueryExample,
      collegeId,
    }).collegeId,
    collegeId,
  );
  for (const extra of [
    { collegeId: "bad" },
    { majorId: "" },
    { stage: 2, grade: 41 },
    { permission: "all" },
  ])
    assert.equal(
      classWorkspaceListQuerySchema.safeParse({
        ...classQueryExample,
        ...extra,
      }).success,
      false,
    );
});
test("大学班级候选明确学院年级组合与专业归属", () => {
  assert.ok(
    classWorkspaceOptionsSchema.safeParse(classWorkspaceOptionsExample).success,
  );
  assert.ok(
    classWorkspaceOptionsSchema.safeParse({
      isUniversity: false,
      grades: [],
      colleges: [],
      majors: [],
      canCreate: false,
    }).success,
  );
  assert.equal(
    classWorkspaceOptionsSchema.safeParse({
      ...classWorkspaceOptionsExample,
      colleges: [
        { ...classWorkspaceOptionsExample.colleges[0], gradeCodes: [46] },
      ],
    }).success,
    false,
  );
});
