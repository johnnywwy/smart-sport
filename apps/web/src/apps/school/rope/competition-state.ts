import type { RopePkRoom } from "@smart-sport/contracts";

/** 战报榜单派生（T-240）：按计分口径降序，平局保持参赛顺序；仅聚合字段。 */
export function pkReportRows(room: RopePkRoom) {
  return room.participants
    .map((participant, index) => ({ participant, index }))
    .sort((left, right) => {
      const score = (p: RopePkRoom["participants"][number]) =>
        room.scoringMode === "total_jumps" ? p.totalJumps : p.avgJumps;
      const diff = score(right.participant) - score(left.participant);
      return diff !== 0 ? diff : left.index - right.index;
    })
    .map(({ participant }) => participant);
}
