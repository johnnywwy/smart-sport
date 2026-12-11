import assert from "node:assert/strict";
import test from "node:test";
import {
  apiErrors,
  studentCheckExample,
  studentCheckInputSchema,
  studentCheckResultSchema,
} from "../dist/index.js";

test("学生查重输入去除首尾空白并拒绝空证件或未知字段", () => {
  const parsed = studentCheckInputSchema.parse({
    idType: " resident_id ",
    idNo: " 33010220120101123x ",
  });
  assert.deepEqual(parsed, {
    idType: "resident_id",
    idNo: "33010220120101123x",
  });
  assert.throws(() =>
    studentCheckInputSchema.parse({ idType: "resident_id", idNo: "   " }),
  );
  assert.throws(() =>
    studentCheckInputSchema.parse({
      idType: "resident_id",
      idNo: "33010220120101123x",
      schoolId: "x",
    }),
  );
});

test("学生查重响应仅返回状态与学校名，不泄露学生明细并包含转学错误码", () => {
  assert.deepEqual(
    studentCheckResultSchema.parse(studentCheckExample),
    studentCheckExample,
  );
  assert.deepEqual(
    studentCheckResultSchema.parse({
      status: "studying_elsewhere",
      schoolName: "示例第一中学",
    }),
    { status: "studying_elsewhere", schoolName: "示例第一中学" },
  );
  assert.throws(() =>
    studentCheckResultSchema.parse({
      status: "studying_elsewhere",
      schoolName: "示例第一中学",
      studentName: "张三",
    }),
  );
  assert.equal(apiErrors[20201].status, 409);
  assert.equal(apiErrors[20202].status, 409);
  assert.equal(apiErrors[20203].status, 409);
});
