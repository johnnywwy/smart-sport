import type { RopePkRoom } from "@smart-sport/contracts";
import { describe, expect, it } from "vitest";
import {
  pkLayoutKind,
  pkRanked,
  pkScoreOf,
  pkTugPercent,
} from "./screen-pk-state";

function participant(
  id: string,
  schoolName: string,
  side: "red" | "blue",
  totalJumps: number,
  avgJumps: number,
  isWinner = false,
): RopePkRoom["participants"][number] {
  return {
    id: `p-${id}`,
    schoolId: `school-${id}`,
    schoolName,
    sessionId: `session-${id}`,
    classDisplayName: `${schoolName} 三年级 1班`,
    side,
    ready: true,
    participantCount: totalJumps > 0 ? 10 : 0,
    totalJumps,
    avgJumps,
    isWinner,
    allowedActions: [],
  };
}

function room(
  participants: RopePkRoom["participants"],
  scoringMode: RopePkRoom["scoringMode"] = "avg_jumps",
  status: RopePkRoom["status"] = "running",
): RopePkRoom {
  return {
    id: "01955635-2780-7000-8000-000000000401",
    inviteCode: null,
    inviteExpiresAt: null,
    hostSchoolId: "school-a",
    hostIdentityId: "host-1",
    mode: "countdown_60",
    scoringMode,
    status,
    serverStartAt: null,
    endedAt: null,
    version: 1,
    participants,
    allowedActions: [],
  };
}

describe("大屏 PK 纯逻辑（T-240）", () => {
  it("2 席走拉锯、3 席起走赛道", () => {
    const duo = room([
      participant("a", "一校", "red", 800, 80),
      participant("b", "二校", "blue", 600, 60),
    ]);
    expect(pkLayoutKind(duo)).toBe("duo");
    expect(
      pkLayoutKind(
        room([
          participant("a", "一校", "red", 800, 80),
          participant("b", "二校", "blue", 600, 60),
          participant("c", "三校", "blue", 500, 50),
        ]),
      ),
    ).toBe("race");
  });

  it("拉锯百分比按计分口径计算，双零时居中", () => {
    const duo = room([
      participant("a", "一校", "red", 800, 80),
      participant("b", "二校", "blue", 200, 20),
    ]);
    expect(pkTugPercent(duo)).toBe(80);
    const zero = room([
      participant("a", "一校", "red", 0, 0),
      participant("b", "二校", "blue", 0, 0),
    ]);
    expect(pkTugPercent(zero)).toBe(50);
  });

  it("按总次数口径排序与人均口径不同", () => {
    const rows = [
      participant("a", "一校", "red", 900, 45),
      participant("b", "二校", "blue", 600, 60),
    ];
    expect(
      pkRanked(room(rows, "total_jumps")).map((p) => p.schoolName),
    ).toEqual(["一校", "二校"]);
    expect(pkRanked(room(rows, "avg_jumps")).map((p) => p.schoolName)).toEqual([
      "二校",
      "一校",
    ]);
    expect(pkScoreOf(rows[0] as never, "total_jumps")).toBe(900);
  });
});
