import assert from "node:assert/strict";
import test from "node:test";
import {
  createTeacherSchema,
  deleteTeacherSchema,
  teacherMutationExamples,
  teacherMutationResultSchema,
  updateTeacherSchema,
} from "../dist/index.js";

test("教师新建与追加分支要求明确确认，默认角色由服务端决定", () => {
  assert.ok(
    createTeacherSchema.safeParse(teacherMutationExamples.create).success,
  );
  assert.ok(
    createTeacherSchema.safeParse(teacherMutationExamples.append).success,
  );
  assert.equal(
    createTeacherSchema.safeParse({
      ...teacherMutationExamples.append,
      account: { mode: "existing", account: "teacher-example" },
    }).success,
    false,
  );
  assert.equal(
    createTeacherSchema.safeParse({
      ...teacherMutationExamples.create,
      account: {
        ...teacherMutationExamples.create.account,
        phone: "13800000000",
      },
      phone: "13800000000",
    }).success,
    true,
  );
});
test("教师修改删除必须携带版本，禁止空修改和未知字段", () => {
  assert.ok(
    updateTeacherSchema.safeParse({ version: 0, name: "新名字" }).success,
  );
  assert.equal(updateTeacherSchema.safeParse({ version: 0 }).success, false);
  assert.equal(
    updateTeacherSchema.safeParse({
      version: 0,
      name: "新名字",
      userId: "内部字段",
    }).success,
    false,
  );
  assert.ok(deleteTeacherSchema.safeParse({ version: 0 }).success);
  assert.equal(deleteTeacherSchema.safeParse({}).success, false);
});
test("教师写入结果只返回临时初始密码，不返回账号密码字段", () => {
  assert.ok(
    teacherMutationResultSchema.safeParse({
      teacherId: "01900000-0000-7000-8000-000000000001",
      memberId: "01900000-0000-7000-8000-000000000002",
      accountCreated: true,
      initialPassword: "123456",
    }).success,
  );
  assert.equal(
    teacherMutationResultSchema.safeParse({
      teacherId: "01900000-0000-7000-8000-000000000001",
      memberId: "01900000-0000-7000-8000-000000000002",
      accountCreated: true,
      initialPassword: "123456",
      passwordHash: "不允许返回",
    }).success,
    false,
  );
});
