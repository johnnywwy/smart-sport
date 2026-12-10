import assert from "node:assert/strict";
import test from "node:test";
import {
  apiErrors,
  createSportTaskSchema,
  guardianTodaySchema,
  sportItemCodeSchema,
  sportTaskExample,
  sportTaskSchema,
  studentTodayTasksSchema,
  submitSportRecordSchema,
  updateSportTaskSchema,
} from "../dist/index.js";

const yearId = "01900000-0000-7000-8000-000000000004";
const semesterId = "01900000-0000-7000-8000-000000000005";
const classId = "01900000-0000-7000-8000-000000000024";

test("运动任务完整响应通过结构校验", () => {
  assert.deepEqual(sportTaskSchema.parse(sportTaskExample), sportTaskExample);
});

test("项目编码只允许小写字母开头的编码", () => {
  assert.equal(sportItemCodeSchema.parse("rope-skipping"), "rope-skipping");
  assert.equal(sportItemCodeSchema.parse("ball"), "ball");
  assert.throws(() => sportItemCodeSchema.parse("Rope"));
  assert.throws(() => sportItemCodeSchema.parse("1rope"));
  assert.throws(() => sportItemCodeSchema.parse("跳绳"));
  assert.throws(() => sportItemCodeSchema.parse(""));
});

test("创建任务必须至少一个目标班级且不重复", () => {
  const future = new Date(Date.now() + 86400000).toISOString();
  const base = {
    academicYearId: yearId,
    semesterId,
    sportItemCode: "running",
    requirementType: "duration",
    requirementValue: 600,
    deadline: future,
    targets: [{ classKind: "admin", classId }],
  };
  assert.equal(createSportTaskSchema.parse(base).targets.length, 1);
  assert.throws(() => createSportTaskSchema.parse({ ...base, targets: [] }));
  assert.throws(() =>
    createSportTaskSchema.parse({
      ...base,
      targets: [
        { classKind: "admin", classId },
        { classKind: "admin", classId },
      ],
    }),
  );
  // 同一班级分属行政班/教学班是两个不同下发对象，允许。
  assert.equal(
    createSportTaskSchema.parse({
      ...base,
      targets: [
        { classKind: "admin", classId },
        { classKind: "teaching", classId },
      ],
    }).targets.length,
    2,
  );
});

test("创建任务要求值必须为正整数且截止时间在未来", () => {
  const future = new Date(Date.now() + 86400000).toISOString();
  const past = new Date(Date.now() - 86400000).toISOString();
  const base = {
    academicYearId: yearId,
    semesterId,
    sportItemCode: "running",
    requirementType: "count",
    requirementValue: 100,
    deadline: future,
    targets: [{ classKind: "admin", classId }],
  };
  assert.throws(() =>
    createSportTaskSchema.parse({ ...base, requirementValue: 0 }),
  );
  assert.throws(() =>
    createSportTaskSchema.parse({ ...base, requirementValue: 1.5 }),
  );
  assert.throws(() => createSportTaskSchema.parse({ ...base, deadline: past }));
});

test("更新任务至少改一项并携带版本", () => {
  assert.equal(
    updateSportTaskSchema.parse({ version: 1, requirementValue: 80 })
      .requirementValue,
    80,
  );
  assert.throws(() => updateSportTaskSchema.parse({ version: 1 }));
  assert.throws(() => updateSportTaskSchema.parse({ requirementValue: 80 }));
});

test("提交打卡只接受正整数值", () => {
  assert.equal(submitSportRecordSchema.parse({ value: 50 }).value, 50);
  assert.throws(() => submitSportRecordSchema.parse({ value: 0 }));
  assert.throws(() => submitSportRecordSchema.parse({ value: -1 }));
  assert.throws(() => submitSportRecordSchema.parse({ value: 1.2 }));
});

test("学生今日任务与家长今日情况结构", () => {
  const student = {
    items: [
      {
        deliveryId: "01900000-0000-7000-8000-000000000023",
        taskId: "01900000-0000-7000-8000-000000000021",
        sportItemCode: "rope-skipping",
        sportItemName: "跳绳",
        requirementType: "count",
        requirementValue: 100,
        label: "每天 100 个",
        deadline: "2026-12-20T15:59:59.000Z",
        classKind: "admin",
        className: "三年级 2 班",
        submittedValue: 63,
        completed: false,
        canSubmit: true,
      },
    ],
    weekSportDays: 4,
  };
  assert.deepEqual(studentTodayTasksSchema.parse(student), student);
  const guardian = {
    studentIndexId: "01900000-0000-7000-8000-000000000030",
    studentName: "示例学生",
    items: [
      {
        deliveryId: "01900000-0000-7000-8000-000000000023",
        taskId: "01900000-0000-7000-8000-000000000021",
        sportItemCode: "rope-skipping",
        sportItemName: "跳绳",
        requirementType: "count",
        requirementValue: 100,
        label: null,
        deadline: "2026-12-20T15:59:59.000Z",
        className: "三年级 2 班",
        submittedValue: 100,
        completed: true,
      },
    ],
    weekSportDays: 4,
  };
  assert.deepEqual(guardianTodaySchema.parse(guardian), guardian);
});

test("运动错误码进入统一错误表", () => {
  for (const code of [20501, 20502, 20503, 20504]) {
    assert.ok(code in apiErrors, `缺少错误码 ${code}`);
  }
});
