import assert from "node:assert/strict";
import test from "node:test";
import {
  createRopePkRoomSchema,
  joinRopePkRoomSchema,
  ropePkControlSchema,
  ropePkPublishSchema,
  ropePkReadySchema,
  ropePkRoomExample,
  ropePkRoomSchema,
  ropePkStreamEventSchema,
} from "../dist/index.js";

const schoolId = "01955635-2780-7000-8000-000000000205";
const sessionId = "01955635-2780-7000-8000-000000000201";

test("PK 创建/加入/就绪/发令形状校验与示例解析", () => {
  assert.ok(createRopePkRoomSchema.safeParse({ schoolId, sessionId }).success);
  assert.ok(
    createRopePkRoomSchema.safeParse({
      schoolId,
      sessionId,
      mode: "countdown_60",
      scoringMode: "total_jumps",
    }).success,
  );
  assert.equal(
    createRopePkRoomSchema.safeParse({ schoolId, sessionId, extra: 1 }).success,
    false,
  );
  assert.ok(
    joinRopePkRoomSchema.safeParse({
      inviteCode: "123456",
      schoolId,
      sessionId,
    }).success,
  );
  assert.equal(
    joinRopePkRoomSchema.safeParse({
      inviteCode: "12345",
      schoolId,
      sessionId,
    }).success,
    false,
  );
  assert.ok(
    ropePkReadySchema.safeParse({ schoolId, sessionId, ready: true }).success,
  );
  assert.ok(
    ropePkControlSchema.safeParse({
      schoolId,
      command: "START",
      version: 2,
    }).success,
  );
  assert.equal(
    ropePkControlSchema.safeParse({ schoolId, command: "RESUME" }).success,
    true,
  );
  assert.ok(ropePkPublishSchema.safeParse({ schoolId, version: 3 }).success);
  assert.ok(ropePkRoomSchema.safeParse(ropePkRoomExample).success);
  assert.ok(
    ropePkStreamEventSchema.safeParse({
      type: "room",
      room: ropePkRoomExample,
      serverTime: "2026-09-01T08:01:00+08:00",
    }).success,
  );
});

test("PK 示例只含聚合字段，不含学生敏感字段", () => {
  const json = JSON.stringify(ropePkRoomExample);
  for (const forbidden of [
    "studentId",
    "studentNo",
    "idCard",
    "phone",
    "gender",
    "birthday",
  ]) {
    assert.equal(json.includes(`"${forbidden}"`), false, forbidden);
  }
  assert.equal(ropePkRoomExample.participants[0].participantCount, 0);
  assert.equal(ropePkRoomExample.participants[0].side, "red");
});
