import assert from "node:assert/strict";
import test from "node:test";
import {
  createTeachingClassSchema,
  deleteTeachingClassSchema,
  setTeachingClassStudentsSchema,
  teachingClassExample,
  teachingClassListQuerySchema,
  teachingClassSchema,
  updateTeachingClassSchema,
} from "../dist/index.js";

test("教学班查询与响应契约显式要求学年学期且拒绝越界参数", () => {
  assert.ok(teachingClassSchema.safeParse(teachingClassExample).success);
  assert.ok(
    teachingClassListQuerySchema.safeParse({
      academicYearId: teachingClassExample.academicYearId,
      semesterId: teachingClassExample.semesterId,
      status: "1",
      keyword: " 篮球 ",
    }).success,
  );
  assert.equal(
    teachingClassListQuerySchema.safeParse({
      academicYearId: teachingClassExample.academicYearId,
    }).success,
    false,
  );
});

test("教学班增删改与学生名单提交校验版本、空修改和重复学生", () => {
  assert.ok(
    createTeachingClassSchema.safeParse({ name: "初二足球选修" }).success,
  );
  assert.equal(
    createTeachingClassSchema.safeParse({ name: "  " }).success,
    false,
  );
  assert.equal(
    updateTeachingClassSchema.safeParse({ version: 0 }).success,
    false,
  );
  assert.ok(
    updateTeachingClassSchema.safeParse({ version: 0, status: 0 }).success,
  );
  assert.ok(deleteTeachingClassSchema.safeParse({ version: 1 }).success);
  assert.ok(
    setTeachingClassStudentsSchema.safeParse({
      version: 0,
      studentIds: [teachingClassExample.id],
    }).success,
  );
  assert.equal(
    setTeachingClassStudentsSchema.safeParse({
      version: 0,
      studentIds: [
        teachingClassExample.id,
        teachingClassExample.id.toUpperCase(),
      ],
    }).success,
    false,
  );
});
