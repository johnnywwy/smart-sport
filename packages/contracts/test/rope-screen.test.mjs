import assert from "node:assert/strict";
import test from "node:test";
import {
  ropePairCodeSchema,
  ropeScoreSyncResultSchema,
  ropeScreenAuthorizeResultSchema,
  ropeScreenPairCodeExample,
  ropeScreenRemoteSchema,
  ropeScreenSnapshotExample,
  ropeScreenStreamEventSchema,
  ropeScreenWaitingSchema,
  syncRopeScoresSchema,
} from "../dist/index.js";

const studentId = "01955635-2780-7000-8000-000000000207";
const sessionId = "01955635-2780-7000-8000-000000000201";
const schoolId = "01955635-2780-7000-8000-000000000205";

test("投屏码只接受 6 位数字，示例与快照可解析且不含敏感字段", () => {
  assert.equal(ropePairCodeSchema.parse("482916"), "482916");
  for (const code of ["12345", "1234567", "abcdef", 123456]) {
    assert.equal(
      ropePairCodeSchema.safeParse(code).success,
      false,
      String(code),
    );
  }
  assert.equal(ropePairCodeSchema.parse(" 123456 "), "123456");
  assert.ok(
    ropeScreenStreamEventSchema.safeParse(ropeScreenSnapshotExample).success,
  );
  assert.ok(
    ropeScreenStreamEventSchema.safeParse(ropeScreenPairCodeExample).success ===
      false,
  );
  const snapshotJson = JSON.stringify(ropeScreenSnapshotExample);
  for (const forbidden of ["studentNo", "name", "idCard", "phone", "gender"]) {
    assert.equal(snapshotJson.includes(forbidden), false, forbidden);
  }
  assert.ok(
    ropeScreenWaitingSchema.parse({
      type: "waiting",
      pairCode: "482916",
      serverTime: "2026-09-01T08:00:00+08:00",
    }),
  );
  assert.ok(
    ropeScreenAuthorizeResultSchema.safeParse({
      screenToken: "opaque-token",
      sessionId,
      schoolId,
      expiresAt: "2026-09-01T10:00:00+08:00",
    }).success,
  );
});

test("遥控指令按命令校验必填字段并拒绝未知命令", () => {
  assert.ok(ropeScreenRemoteSchema.safeParse({ command: "START" }).success);
  assert.ok(
    ropeScreenRemoteSchema.safeParse({ command: "VIEW_SWITCH", view: "live" })
      .success,
  );
  assert.ok(
    ropeScreenRemoteSchema.safeParse({
      command: "LAYOUT_SWITCH",
      layout: "bubble",
    }).success,
  );
  assert.ok(
    ropeScreenRemoteSchema.safeParse({
      command: "SOUND_TOGGLE",
      soundOn: false,
    }).success,
  );
  for (const input of [
    { command: "VIEW_SWITCH" },
    { command: "LAYOUT_SWITCH" },
    { command: "SOUND_TOGGLE" },
    { command: "view_switch", view: "live" },
    { command: "START", extra: 1 },
  ]) {
    assert.equal(
      ropeScreenRemoteSchema.safeParse(input).success,
      false,
      JSON.stringify(input),
    );
  }
});

test("转存请求默认跳绳项目与同步运动记录，重复学生被拒", () => {
  assert.deepEqual(syncRopeScoresSchema.parse({}), {
    sportItemCode: "rope-skipping",
    syncSportSubmission: true,
  });
  assert.ok(
    syncRopeScoresSchema.safeParse({ studentIds: [studentId] }).success,
  );
  assert.equal(
    syncRopeScoresSchema.safeParse({ studentIds: [studentId, studentId] })
      .success,
    false,
  );
  assert.ok(
    ropeScoreSyncResultSchema.safeParse({
      sessionId,
      sportItemCode: "rope-skipping",
      syncedCount: 1,
      submissionCount: 1,
      skippedCount: 0,
      items: [
        {
          studentId,
          recordId: "01955635-2780-7000-8000-000000000209",
          syncedScoreId: "01955635-2780-7000-8000-000000000301",
          syncedSubmissionId: "01955635-2780-7000-8000-000000000302",
          scoreId: "01955635-2780-7000-8000-000000000301",
          score: 90,
          level: "excellent",
          skippedReason: null,
        },
      ],
    }).success,
  );
});

import { ropeScreenAuthorizedSchema } from "../dist/index.js";

test("配对桥接 authorized 事件只含令牌与场次绑定，不含敏感字段", () => {
  const parsed = ropeScreenAuthorizedSchema.parse({
    type: "authorized",
    screenToken: "opaque-token-237",
    sessionId,
    schoolId,
    expiresAt: "2026-09-01T10:00:00+08:00",
    serverTime: "2026-09-01T08:05:00+08:00",
  });
  assert.ok(
    ropeScreenStreamEventSchema.safeParse(parsed).success,
    "authorized 应进入大屏流联合类型",
  );
  const json = JSON.stringify(parsed);
  for (const forbidden of ["studentNo", "idCard", "phone", "name"]) {
    assert.equal(json.includes(`"${forbidden}"`), false, forbidden);
  }
});
