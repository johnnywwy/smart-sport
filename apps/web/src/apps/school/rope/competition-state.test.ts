import type { RopePkRoom } from "@smart-sport/contracts";
import { describe, expect, it } from "vitest";
import { pkReportRows } from "./competition-state";

function participant(
  id: string,
  schoolName: string,
  totalJumps: number,
  avgJumps: number,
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

function room(
  participants: RopePkRoom["participants"],
  scoringMode: RopePkRoom["scoringMode"],
): RopePkRoom {
  return {
    id: "01955635-2780-7000-8000-000000000401",
    inviteCode: null,
    inviteExpiresAt: null,
    hostSchoolId: "school-a",
    hostIdentityId: "host-1",
    mode: "countdown_60",
    scoringMode,
    status: "finished",
    serverStartAt: null,
    endedAt: null,
    version: 1,
    participants,
    allowedActions: [],
  };
}

describe("PK 战报榜单派生（T-240）", () => {
  it("人均口径与总次数口径排序不同", () => {
    const rows = [
      participant("a", "一校", 900, 45),
      participant("b", "二校", 600, 60),
    ];
    expect(
      pkReportRows(room(rows, "avg_jumps")).map((r) => r.schoolName),
    ).toEqual(["二校", "一校"]);
    expect(
      pkReportRows(room(rows, "total_jumps")).map((r) => r.schoolName),
    ).toEqual(["一校", "二校"]);
  });

  it("平局时保持参赛顺序", () => {
    const rows = [
      participant("a", "一校", 800, 80),
      participant("b", "二校", 800, 80),
    ];
    expect(
      pkReportRows(room(rows, "avg_jumps")).map((r) => r.schoolName),
    ).toEqual(["一校", "二校"]);
  });
});
