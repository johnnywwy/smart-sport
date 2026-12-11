import assert from "node:assert/strict";
import test from "node:test";
import {
  createStudentSchema,
  deleteStudentSchema,
  generateStudentAccountsResultSchema,
  studentCapabilitiesSchema,
  studentListQuerySchema,
  studentSchema,
  studentSensitiveSchema,
  updateStudentSchema,
} from "../dist/index.js";

test("学生列表显式日历、筛选与标准分页", () => {
  const query = studentListQuerySchema.parse({
    academicYearId: "01900000-0000-7000-8000-000000000004",
    semesterId: "01900000-0000-7000-8000-000000000005",
    page: "1",
    pageSize: "20",
    status: "studying",
  });
  assert.equal(query.pageSize, 20);
  assert.equal(query.status, "studying");
});

test("学生响应只接受脱敏证件号与教学班名称", () => {
  assert.throws(() =>
    studentSchema.parse({
      id: "01900000-0000-7000-8000-000000000001",
      studentNo: "S001",
      name: "张三",
      gender: 1,
      birthday: "2012-01-01T00:00:00.000Z",
      idType: "resident_id",
      maskedIdNo: "330***********123x",
      classId: "01900000-0000-7000-8000-000000000002",
      className: "初三(1)班",
      teachingClasses: [],
      status: "studying",
      version: 0,
      allowedActions: [],
      idCardEnc: "secret",
    }),
  );
});

test("新增学生要求完整证件与班级且拒绝未知字段", () => {
  const parsed = createStudentSchema.parse({
    studentNo: " 20260101 ",
    name: " 张小明 ",
    gender: 1,
    birthday: "2012-05-10T00:00:00.000Z",
    idType: "resident_id",
    idNo: " 33010620120510123X ",
    classId: "01900000-0000-7000-8000-000000000002",
  });
  assert.equal(parsed.studentNo, "20260101");
  assert.equal(parsed.name, "张小明");
  assert.equal(parsed.idNo, "33010620120510123X");
  assert.throws(() =>
    createStudentSchema.parse({
      studentNo: "20260101",
      name: "张小明",
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      classId: "01900000-0000-7000-8000-000000000002",
    }),
  );
});

test("编辑与删除学生校验版本、证件成对及非空修改", () => {
  assert.throws(() => updateStudentSchema.parse({ version: 0 }));
  assert.throws(() =>
    updateStudentSchema.parse({ version: 0, idType: "resident_id" }),
  );
  assert.throws(() =>
    updateStudentSchema.parse({ version: 0, idNo: "33010620120510123X" }),
  );
  const updated = updateStudentSchema.parse({
    version: 1,
    name: "李四",
    status: "suspended",
  });
  assert.equal(updated.status, "suspended");
  assert.equal(deleteStudentSchema.parse({ version: 2 }).version, 2);
});

test("学生能力与敏感信息响应结构合法", () => {
  const cap = studentCapabilitiesSchema.parse({
    canCreate: true,
    canImport: false,
    canViewSensitive: false,
    canResetPassword: true,
    documentTypes: [{ value: "resident_id", label: "居民身份证" }],
  });
  assert.equal(cap.documentTypes.length, 1);
  const sensitive = studentSensitiveSchema.parse({
    id: "01900000-0000-7000-8000-000000000001",
    idType: "resident_id",
    idNo: "33010620120510123X",
  });
  assert.equal(sensitive.idNo, "33010620120510123X");
  const generated = generateStudentAccountsResultSchema.parse({
    generated: [
      {
        studentId: "01900000-0000-7000-8000-000000000001",
        studentNo: "20260101",
        name: "张小明",
        username: "stu_xxx",
        initialPassword: "123456",
      },
    ],
    pendingCount: 0,
  });
  assert.equal(generated.generated[0].username.startsWith("stu_"), true);
});
