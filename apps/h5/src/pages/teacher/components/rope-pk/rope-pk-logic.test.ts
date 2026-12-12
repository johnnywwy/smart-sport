import type { RopePkRoom } from "@smart-sport/contracts";
import { describe, expect, it } from "vitest";
import {
  canEnterInviteCode,
  pkInviteSecondsLeft,
  pkReportRows,
  pkScoreOf,
} from "./rope-pk-logic";

describe("连麦 PK 纯逻辑（T-239）", () => {
  it("计分模式切换分数口径", () => {
    const room = baseRoom([]);
    const p = room.participants[0];
    if (!p) throw new Error("fixture missing");
    expect(pkScoreOf(p, "avg_jumps")).toBe(80);
    expect(pkScoreOf(p, "total_jumps")).toBe(800);
  });

  it("战报按人均降序、平局保持加入顺序", () => {
    const room = baseRoom([
      participant("b", "第二校", 40, 400),
      participant("a", "第一校", 80, 800),
      participant("c", "第三校", 80, 900),
    ]);
    expect(pkReportRows(room).map((r) => r.schoolName)).toEqual([
      "第一校",
      "第三校",
      "第二校",
    ]);
  });

  it("邀请码剩余秒向上取整且不为负", () => {
    const room = baseRoom([], "2026-09-01T08:10:00+08:00");
    const now = Date.parse("2026-09-01T08:09:00.500+08:00");
    expect(pkInviteSecondsLeft(room, now)).toBe(60);
    expect(pkInviteSecondsLeft(room, now + 120_000)).toBe(0);
    expect(pkInviteSecondsLeft(baseRoom([], null), now)).toBeNull();
  });

  it("邀请码必须是 6 位数字", () => {
    expect(canEnterInviteCode("731905")).toBe(true);
    expect(canEnterInviteCode(" 731905 ")).toBe(true);
    expect(canEnterInviteCode("73190")).toBe(false);
    expect(canEnterInviteCode("73a905")).toBe(false);
  });
});

function participant(
  id: string,
  schoolName: string,
  avgJumps: number,
  totalJumps: number,
): RopePkRoom["participants"][number] {
  return {
    id: `p-${id}`,
    schoolId: `school-${id}`,
    schoolName,
    sessionId: `session-${id}`,
    classDisplayName: `${schoolName} 三年级 1班`,
    side: "red",
    ready: true,
    participantCount: 10,
    totalJumps,
    avgJumps,
    isWinner: false,
    allowedActions: [],
  };
}

function baseRoom(
  participants: RopePkRoom["participants"],
  inviteExpiresAt: string | null = "2026-09-01T08:10:00+08:00",
): RopePkRoom {
  const rows =
    participants.length > 0
      ? participants
      : [participant("a", "示范小学", 80, 800)];
  return {
    id: "01955635-2780-7000-8000-000000000401",
    inviteCode: "731905",
    inviteExpiresAt,
    hostSchoolId: "school-a",
    hostIdentityId: "host-1",
    mode: "countdown_60",
    scoringMode: "avg_jumps",
    status: "running",
    serverStartAt: null,
    endedAt: null,
    version: 1,
    participants: rows,
    allowedActions: [],
  };
}
