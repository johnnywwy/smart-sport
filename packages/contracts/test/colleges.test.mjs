import assert from "node:assert/strict";
import test from "node:test";
import {
  apiErrors,
  collegeExample,
  collegeListQuerySchema,
  collegeSchema,
  createCollegeSchema,
  createMajorSchema,
  deleteCollegeResourceSchema,
  majorExample,
  majorListQuerySchema,
  majorSchema,
  restoreCollegeResourceSchema,
  updateCollegeSchema,
  updateMajorSchema,
} from "../dist/index.js";

test("院系专业契约示例与分页搜索，学院筛选必须是技术标识", () => {
  assert.ok(collegeSchema.safeParse(collegeExample).success);
  assert.ok(majorSchema.safeParse(majorExample).success);
  assert.deepEqual(collegeListQuerySchema.parse({ keyword: " 学院 " }), {
    page: 1,
    pageSize: 20,
    keyword: "学院",
  });
  assert.equal(collegeListQuerySchema.parse({ deleted: "true" }).deleted, true);
  assert.equal(
    collegeListQuerySchema.parse({ deleted: "false" }).deleted,
    false,
  );
  assert.equal(
    collegeListQuerySchema.safeParse({ deleted: "1" }).success,
    false,
  );
  assert.ok(
    majorListQuerySchema.safeParse({ collegeId: collegeExample.id }).success,
  );
  for (const q of [
    { collegeId: "all" },
    { pageSize: 101 },
    { keyword: "a".repeat(101) },
    { scope: "all" },
  ])
    assert.equal(majorListQuerySchema.safeParse(q).success, false);
});
test("写入不接受空名、非法排序、缺失版本和客户端越界字段", () => {
  assert.deepEqual(createCollegeSchema.parse({ name: " 体育学院 " }), {
    name: "体育学院",
    sort: 0,
  });
  assert.ok(
    createMajorSchema.safeParse({
      name: "体育教育",
      collegeId: collegeExample.id,
    }).success,
  );
  for (const data of [
    { name: " " },
    { name: "a".repeat(101) },
    { name: "学院", sort: 1.5 },
    { name: "学院", sort: 2147483648 },
    { name: "学院", schoolId: collegeExample.id },
  ])
    assert.equal(createCollegeSchema.safeParse(data).success, false);
  assert.equal(
    updateCollegeSchema.safeParse({ name: "学院", sort: 0 }).success,
    false,
  );
  assert.equal(
    updateMajorSchema.safeParse({ name: "专业", collegeId: collegeExample.id })
      .success,
    false,
  );
  assert.equal(
    deleteCollegeResourceSchema.safeParse({ version: -1 }).success,
    false,
  );
  assert.equal(apiErrors[20106].status, 409);
  assert.ok(restoreCollegeResourceSchema.safeParse({ version: 2 }).success);
  assert.equal(restoreCollegeResourceSchema.safeParse({}).success, false);
});
