import assert from "node:assert/strict";
import test from "node:test";
import {
  administrativeClassExample,
  classQueryExample,
} from "../dist/class-examples.js";
import {
  administrativeClassListSchema,
  classListQuerySchema,
} from "../dist/index.js";

test("行政班示例及分页查询符合契约", () => {
  assert.ok(classListQuerySchema.safeParse(classQueryExample).success);
  assert.ok(
    administrativeClassListSchema.safeParse({
      items: [administrativeClassExample],
      total: 1,
      page: 1,
      pageSize: 20,
    }).success,
  );
  assert.equal(
    classListQuerySchema.parse({
      ...classQueryExample,
      stage: "2",
      grade: "23",
      page: "2",
    }).page,
    2,
  );
});
test("拒绝缺日历、非法年级、跨学段和越界分页", () => {
  for (const override of [
    { academicYearId: undefined },
    { semesterId: undefined },
    { grade: 17 },
    { grade: 25 },
    { stage: 1, grade: 23 },
    { page: 0 },
    { pageSize: 101 },
    { keyword: "字".repeat(101) },
    { scope: "all" },
  ])
    assert.equal(
      classListQuerySchema.safeParse({ ...classQueryExample, ...override })
        .success,
      false,
    );
});
