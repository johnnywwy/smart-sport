import type { RopePkRoom } from "@smart-sport/contracts";

/**
 * 大屏 PK 纯逻辑（T-240）：只对已由服务端脱敏的房间聚合做派生。
 * 2 席走红蓝拉锯，3–8 席走竞速赛道；finished 后出领奖台。
 */
export function pkScoreOf(
  participant: RopePkRoom["participants"][number],
  scoringMode: RopePkRoom["scoringMode"],
): number {
  return scoringMode === "total_jumps"
    ? participant.totalJumps
    : participant.avgJumps;
}

export function pkRanked(room: RopePkRoom) {
  return [...room.participants].sort((a, b) => {
    const diff =
      pkScoreOf(b, room.scoringMode) - pkScoreOf(a, room.scoringMode);
    if (diff !== 0) return diff;
    return b.totalJumps - a.totalJumps;
  });
}

/** 红蓝拉锯配比：红方分数占总分比例（0–100 的整数百分比），双零时 50%。 */
export function pkTugPercent(room: RopePkRoom): number {
  const [first, second] = room.participants;
  if (!first || !second) return 50;
  const red = pkScoreOf(first, room.scoringMode);
  const blue = pkScoreOf(second, room.scoringMode);
  const total = red + blue;
  if (total <= 0) return 50;
  return Math.round((red / total) * 100);
}

export function pkLayoutKind(room: RopePkRoom): "duo" | "race" {
  return room.participants.length <= 2 ? "duo" : "race";
}

export function pkWinners(room: RopePkRoom) {
  return pkRanked(room).filter((p) => p.isWinner);
}
