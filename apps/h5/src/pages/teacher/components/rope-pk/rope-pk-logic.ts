import type {
  RopePkRoom,
  RopePkRoomStatus,
  RopePkScoringMode,
} from "@smart-sport/contracts";

/**
 * 连麦 PK 控场纯逻辑（T-239）：按钮可用性只认服务端返回的 allowedActions，
 * 本地只做状态文案、邀请码剩余秒数与战报行派生，避免页面组件堆条件。
 */
export const ROPE_PK_STATUS_LABEL: Record<RopePkRoomStatus, string> = {
  waiting: "等待应战",
  ready: "双方就绪",
  running: "对战中",
  paused: "已暂停",
  finished: "已结束",
};

export const ROPE_PK_SCORING_LABEL: Record<RopePkScoringMode, string> = {
  avg_jumps: "人均次数",
  total_jumps: "总次数",
};

export function pkScoreOf(
  participant: RopePkRoom["participants"][number],
  scoringMode: RopePkScoringMode,
): number {
  return scoringMode === "total_jumps"
    ? participant.totalJumps
    : participant.avgJumps;
}

/** 战报行：按计分模式降序，平局保持加入顺序；仅聚合字段，不拼学生明细。 */
export function pkReportRows(room: RopePkRoom) {
  return room.participants
    .map((participant, index) => ({ participant, index }))
    .sort((left, right) => {
      const diff =
        pkScoreOf(right.participant, room.scoringMode) -
        pkScoreOf(left.participant, room.scoringMode);
      return diff !== 0 ? diff : left.index - right.index;
    })
    .map(({ participant }) => participant);
}

export function pkInviteSecondsLeft(
  room: RopePkRoom,
  nowMs: number,
): number | null {
  if (!room.inviteExpiresAt) return null;
  const expiresMs = Date.parse(room.inviteExpiresAt);
  if (Number.isNaN(expiresMs)) return null;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));
}

export function canEnterInviteCode(code: string): boolean {
  return /^[0-9]{6}$/.test(code.trim());
}
