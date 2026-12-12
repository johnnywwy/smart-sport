import { describe, expect, it } from "vitest";
import {
  applyRemote,
  countdownBeeps,
  rankStudents,
  sessionStatusLabel,
  totalJumps,
} from "./screen-state";

const stu = (id: string, jumps: number, trips: number) => ({
  studentId: id,
  jumps,
  trips,
  durationSec: 60,
  syncedScoreId: null,
  syncedSubmissionId: null,
});

describe("免登投屏大屏纯逻辑（T-237）", () => {
  it("remote 事件只覆盖有值字段，未指定项保持原样", () => {
    const next = applyRemote("live", "bubble", true, {
      type: "remote",
      command: "VIEW_SWITCH",
      view: "pk",
      layout: null,
      soundOn: null,
      serverTime: "2026-09-01T08:00:00+08:00",
    });
    expect(next).toEqual({ view: "pk", layout: "bubble", soundOn: true });
  });

  it("排行榜按次数降序、断绳少者优先，总次数正确累加", () => {
    const ranked = rankStudents([
      stu("a", 90, 1),
      stu("b", 120, 9),
      stu("c", 120, 2),
    ]);
    expect(ranked.map((s) => s.studentId)).toEqual(["c", "b", "a"]);
    expect(totalJumps(ranked)).toBe(330);
  });

  it("START 才有倒计时三声，其他命令不鸣", () => {
    expect(countdownBeeps("START")).toEqual([0, 400, 800]);
    expect(countdownBeeps("PAUSE")).toEqual([]);
    expect(sessionStatusLabel("running")).toBe("进行中");
  });
});
