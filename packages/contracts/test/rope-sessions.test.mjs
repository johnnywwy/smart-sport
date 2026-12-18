import assert from "node:assert/strict";
import test from "node:test";
import {
  createRopeSessionSchema,
  ropeAttendanceExample,
  ropeAttendanceSchema,
  ropeControlResultSchema,
  ropeControlSchema,
  ropeRecordExample,
  ropeRecordSchema,
  ropeSessionExample,
  ropeSessionListQuerySchema,
  ropeSessionSchema,
  ropeStreamEventSchema,
  ropeTelemetrySchema,
  submitRopeAttendanceSchema,
  updateRopeSessionSchema,
} from "../dist/index.js";

const classId = ropeSessionExample.classIds[0];

test("跳绳场次契约示例、列表查询与写形状", () => {
  assert.ok(ropeSessionSchema.safeParse(ropeSessionExample).success);
  assert.ok(ropeAttendanceSchema.safeParse(ropeAttendanceExample).success);
  assert.ok(ropeRecordSchema.safeParse(ropeRecordExample).success);
  assert.deepEqual(
    ropeSessionListQuerySchema.parse({ status: "running", page: "2" }),
    { page: 2, pageSize: 20, status: "running" },
  );
  assert.equal(
    ropeSessionListQuerySchema.safeParse({ status: "done" }).success,
    false,
  );
  assert.deepEqual(
    createRopeSessionSchema.parse({
      academicYearId: ropeSessionExample.academicYearId,
      semesterId: ropeSessionExample.semesterId,
      title: " 跳绳课 ",
      classIds: [classId],
    }),
    {
      academicYearId: ropeSessionExample.academicYearId,
      semesterId: ropeSessionExample.semesterId,
      sessionType: "practice",
      title: "跳绳课",
      mode: "free",
      classIds: [classId],
    },
  );
});

test("目标计数缺目标值、班级重复与未知字段被拒", () => {
  const base = {
    academicYearId: ropeSessionExample.academicYearId,
    semesterId: ropeSessionExample.semesterId,
    title: "达标跳",
    classIds: [classId],
  };
  assert.equal(
    createRopeSessionSchema.safeParse({ ...base, mode: "target_count" })
      .success,
    false,
  );
  assert.ok(
    createRopeSessionSchema.safeParse({
      ...base,
      mode: "target_count",
      targetValue: 100,
    }).success,
  );
  assert.equal(
    createRopeSessionSchema.safeParse({ ...base, classIds: [classId, classId] })
      .success,
    false,
  );
  assert.equal(
    createRopeSessionSchema.safeParse({ ...base, classIds: [] }).success,
    false,
  );
  assert.equal(
    createRopeSessionSchema.safeParse({
      ...base,
      schoolId: ropeSessionExample.id,
    }).success,
    false,
  );
  assert.equal(updateRopeSessionSchema.safeParse({ ...base }).success, false);
  assert.ok(updateRopeSessionSchema.safeParse({ ...base, version: 3 }).success);
});

test("群控命令只接受白名单，计数与考勤拒绝负数和多余字段", () => {
  assert.ok(ropeControlSchema.safeParse({ command: "STOP" }).success);
  assert.ok(
    ropeControlResultSchema.safeParse({
      id: ropeSessionExample.id,
      version: 1,
      status: "finished",
      command: "STOP",
      serverTime: "2026-09-01T08:00:00+08:00",
    }).success,
  );
  for (const command of ["START_NOW", "view_switch", "", 1]) {
    assert.equal(ropeControlSchema.safeParse({ command }).success, false);
  }
  assert.ok(
    ropeTelemetrySchema.safeParse({
      studentId: ropeAttendanceExample.studentId,
      jumps: 100,
      trips: 2,
      clientSeq: 7,
    }).success,
  );
  for (const data of [
    { studentId: ropeAttendanceExample.studentId, jumps: -1, trips: 0 },
    { studentId: ropeAttendanceExample.studentId, jumps: 1.5, trips: 0 },
    {
      studentId: ropeAttendanceExample.studentId,
      jumps: 1,
      trips: 0,
      battery: 101,
    },
    {
      studentId: ropeAttendanceExample.studentId,
      jumps: 1,
      trips: 0,
      extra: 1,
    },
  ]) {
    assert.equal(ropeTelemetrySchema.safeParse(data).success, false);
  }
  assert.ok(
    submitRopeAttendanceSchema.safeParse({
      studentId: ropeAttendanceExample.studentId,
    }).success,
  );
  assert.equal(
    submitRopeAttendanceSchema.safeParse({
      studentId: ropeAttendanceExample.studentId,
      photoUrl: "https://example.com/a.jpg",
    }).success,
    false,
  );
});

test("SSE 事件只认四种类型且快照结构完整", () => {
  assert.ok(
    ropeStreamEventSchema.safeParse({
      type: "snapshot",
      sessionId: ropeSessionExample.id,
      schoolId: ropeSessionExample.id,
      status: "running",
      serverTime: "2026-09-01T08:00:00+08:00",
      records: [ropeRecordExample],
      attendances: [ropeAttendanceExample],
    }).success,
  );
  assert.ok(
    ropeStreamEventSchema.safeParse({
      type: "control",
      sessionId: ropeSessionExample.id,
      schoolId: ropeSessionExample.id,
      command: "STOP",
      status: "finished",
      version: 4,
      serverTime: "2026-09-01T08:00:00+08:00",
    }).success,
  );
  assert.equal(
    ropeStreamEventSchema.safeParse({
      type: "screen",
      sessionId: ropeSessionExample.id,
    }).success,
    false,
  );
});
