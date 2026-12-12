import type {
  RopeAttendance,
  RopeControl,
  RopeRecord,
  RopeSession,
} from "@smart-sport/contracts";

/**
 * 教师遥控台纯逻辑（T-235）：状态机按钮映射、考勤/成绩汇总不在前端另算，
 * 这里只做“当前状态下可点哪些按钮”与“列表计数展示”的派生，避免页面组件堆条件。
 */
export type RopeControlAction = {
  command: RopeControl["command"];
  label: string;
  danger?: boolean;
};

const CONTROL_BY_STATUS: Record<RopeSession["status"], RopeControlAction[]> = {
  draft: [
    { command: "READY", label: "准备就绪" },
    { command: "START", label: "开始" },
    { command: "STOP", label: "结束下课", danger: true },
  ],
  ready: [
    { command: "START", label: "开始" },
    { command: "PAUSE", label: "暂停" },
    { command: "STOP", label: "结束下课", danger: true },
  ],
  running: [
    { command: "PAUSE", label: "暂停" },
    { command: "STOP", label: "结束下课", danger: true },
  ],
  paused: [
    { command: "RESUME", label: "继续" },
    { command: "START", label: "重新开始" },
    { command: "STOP", label: "结束下课", danger: true },
  ],
  finished: [{ command: "LOCK", label: "锁定发布" }],
  locked: [],
};

export function controlsForStatus(
  status: RopeSession["status"],
): RopeControlAction[] {
  return CONTROL_BY_STATUS[status];
}

export function canSyncScores(status: RopeSession["status"]): boolean {
  return status === "finished" || status === "locked";
}

export function attendanceSummary(attendances: RopeAttendance[]) {
  return {
    total: attendances.length,
    present: attendances.filter(
      (a) => a.status === "present" || a.status === "late",
    ).length,
    absent: attendances.filter((a) => a.status === "absent").length,
    leave: attendances.filter((a) => a.status === "leave").length,
  };
}

export function recordLeaderboard(records: RopeRecord[]) {
  return [...records].sort((a, b) => {
    if (b.jumps !== a.jumps) return b.jumps - a.jumps;
    return a.trips - b.trips;
  });
}

export const ROPE_STATUS_LABEL: Record<RopeSession["status"], string> = {
  draft: "待准备",
  ready: "已就绪",
  running: "进行中",
  paused: "已暂停",
  finished: "已结束",
  locked: "已锁定",
};

export const ROPE_VIEW_OPTIONS = [
  { value: "attendance", label: "考勤领绳屏" },
  { value: "live", label: "全班实时屏" },
  { value: "pk", label: "PK 对决屏" },
  { value: "podium", label: "领奖台屏" },
] as const;

export const ROPE_LAYOUT_OPTIONS = [
  { value: "bubble", label: "气泡升空" },
  { value: "spectrum", label: "频谱柱" },
  { value: "honeycomb", label: "科幻蜂窝" },
  { value: "cards", label: "卡片矩阵" },
  { value: "ranking", label: "排行列表" },
] as const;

export type RopeScreenView = (typeof ROPE_VIEW_OPTIONS)[number]["value"];
export type RopeScreenLayout = (typeof ROPE_LAYOUT_OPTIONS)[number]["value"];
