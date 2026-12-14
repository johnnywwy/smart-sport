import { describe, expect, it } from "vitest";
import {
  attendanceSummary,
  canSyncScores,
  controlsForStatus,
  formatClock,
  modeSeconds,
  nextAttendanceState,
  ROPE_SCREEN_LAYOUTS,
  recordLeaderboard,
} from "./rope-console-logic";

describe("教师遥控台纯逻辑（T-235）", () => {
  it("运行中只能暂停或结束下课，不给锁发", () => {
    expect(controlsForStatus("running").map((c) => c.command)).toEqual([
      "PAUSE",
      "STOP",
    ]);
  });

  it("草稿可准备/开始/结束，暂停可继续或重开", () => {
    expect(controlsForStatus("draft").map((c) => c.command)).toEqual([
      "READY",
      "START",
      "STOP",
    ]);
    expect(controlsForStatus("paused").map((c) => c.command)).toEqual([
      "RESUME",
      "START",
      "STOP",
    ]);
  });

  it("只有 finished/locked 可转存草稿", () => {
    expect(canSyncScores("running")).toBe(false);
    expect(canSyncScores("finished")).toBe(true);
    expect(canSyncScores("locked")).toBe(true);
  });

  it("排行榜按次数降序、断绳少者优先", () => {
    const rows = recordLeaderboard([
      baseRecord("a", 90, 5),
      baseRecord("b", 120, 9),
      baseRecord("c", 120, 2),
    ]);
    expect(rows.map((r) => r.studentId)).toEqual(["c", "b", "a"]);
  });

  it("考勤汇总只数已提交记录", () => {
    const summary = attendanceSummary([
      baseAttendance("present"),
      baseAttendance("late"),
      baseAttendance("absent"),
      baseAttendance("leave"),
    ]);
    expect(summary).toEqual({ total: 4, present: 2, absent: 1, leave: 1 });
  });

  it("模式秒数与时钟格式对齐群控台倒计时", () => {
    expect(modeSeconds("countdown_60")).toBe(60);
    expect(modeSeconds("countdown_120")).toBe(120);
    expect(modeSeconds("free")).toBe(60);
    expect(formatClock(65)).toBe("01:05");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(-3)).toBe("00:00");
  });

  it("随堂考勤三态循环：出勤→见习→缺勤→出勤", () => {
    expect(nextAttendanceState("present")).toBe("leave");
    expect(nextAttendanceState("leave")).toBe("absent");
    expect(nextAttendanceState("absent")).toBe("present");
  });

  it("大屏遥控五种视图齐全且映射真实排版枚举", () => {
    expect(ROPE_SCREEN_LAYOUTS.map((l) => l.value)).toEqual([
      "bubble",
      "spectrum",
      "honeycomb",
      "cards",
      "ranking",
    ]);
    expect(ROPE_SCREEN_LAYOUTS.map((l) => l.name)).toContain("🫧 50人气泡升空");
  });
});

function baseRecord(
  studentId: string,
  jumps: number,
  trips: number,
): import("@smart-sport/contracts").RopeRecord {
  return {
    id: `rec-${studentId}`,
    sessionId: "s1",
    studentId,
    deviceId: null,
    jumps,
    trips,
    durationSec: 60,
    rpmAvg: null,
    rpmPeak: null,
    rank: null,
    syncedScoreId: null,
    syncedSubmissionId: null,
    version: 1,
    allowedActions: ["view"],
  };
}

function baseAttendance(
  status: "present" | "late" | "absent" | "leave",
): import("@smart-sport/contracts").RopeAttendance {
  return {
    id: `att-${status}-x`,
    sessionId: "s1",
    studentId: "stu",
    status,
    method: "manual" as const,
    photoFileId: null,
    confirmedBy: null,
    version: 1,
    allowedActions: [],
  };
}
