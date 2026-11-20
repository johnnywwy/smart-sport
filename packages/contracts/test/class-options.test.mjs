import assert from "node:assert/strict";
import test from "node:test";
import { classQueryExample } from "../dist/class-examples.js";
import {
  classOptionsExample,
  classOptionsQuerySchema,
  classOptionsSchema,
} from "../dist/index.js";

test("班级候选显式日历与动作，接受空可见范围", () => {
  const { academicYearId, semesterId } = classQueryExample;
  for (const action of ["view", "create"])
    assert.ok(
      classOptionsQuerySchema.safeParse({ academicYearId, semesterId, action })
        .success,
    );
  assert.ok(classOptionsSchema.safeParse(classOptionsExample).success);
  assert.ok(
    classOptionsSchema.safeParse({ grades: [], canCreate: false }).success,
  );
  for (const query of [
    { academicYearId, semesterId },
    { academicYearId, semesterId, action: "update" },
    { academicYearId, action: "view" },
    { academicYearId, semesterId, action: "view", scope: "all" },
  ])
    assert.equal(classOptionsQuerySchema.safeParse(query).success, false);
});
test("候选年级须为有效学段的年级，入学年份为有效业务年份", () => {
  for (const change of [
    { stage: 5 },
    { stage: 1 },
    { code: 17 },
    { entryYear: 0 },
    { entryYear: 9999 },
    { code: 46 },
    { name: "" },
  ])
    assert.equal(
      classOptionsSchema.safeParse({
        ...classOptionsExample,
        grades: [{ ...classOptionsExample.grades[0], ...change }],
      }).success,
      false,
    );
});
