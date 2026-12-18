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

/** 设计稿方案 B 的「大屏遥控」五种实时视图（与 Web 大屏 /screen 的排版一一对应）。 */
export const ROPE_SCREEN_LAYOUTS: {
  value: RopeScreenLayout;
  name: string;
  desc: string;
}[] = [
  { value: "bubble", name: "🫧 50人气泡升空", desc: "适合全班随堂比拼" },
  { value: "spectrum", name: "📶 50柱频谱墙", desc: "节奏感强，一眼看排名" },
  { value: "honeycomb", name: "⬡ 50人蜂窝阵", desc: "全班状态一览无余" },
  { value: "cards", name: "⚡ 2班红蓝 PK", desc: "热血对决 + 能量波" },
  { value: "ranking", name: "🏁 多班火箭赛道", desc: "最多 8 班同屏竞速" },
];

/** 场次模式 → 设计稿群控台三段模式（契约枚举 countdown_60/countdown_120/free/target_count）。 */
export const ROPE_MODE_OPTIONS: {
  value: RopeSession["mode"];
  label: string;
}[] = [
  { value: "countdown_60", label: "1分钟定时" },
  { value: "countdown_120", label: "2分钟耐力" },
  { value: "free", label: "自由跳" },
];

export function modeSeconds(mode: RopeSession["mode"]): number {
  return mode === "countdown_120" ? 120 : 60;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

/** 设计稿随堂考勤三态循环：出勤 → 见习(leave) → 缺勤(absent)，服务端契约无“见习”枚举，见习以 leave 落盘。 */
export type AttendanceCycleState = "present" | "leave" | "absent";

export const ATTENDANCE_CYCLE: AttendanceCycleState[] = [
  "present",
  "leave",
  "absent",
];

export const ATTENDANCE_STATE_LABEL: Record<AttendanceCycleState, string> = {
  present: "出勤",
  leave: "见习",
  absent: "缺勤",
};

export function nextAttendanceState(
  state: AttendanceCycleState,
): AttendanceCycleState {
  const index = ATTENDANCE_CYCLE.indexOf(state);
  return ATTENDANCE_CYCLE[(index + 1) % ATTENDANCE_CYCLE.length] ?? "present";
}

/** 设计稿预览柱高（遥控页「大屏实时画面」示意条，非业务数据）。 */
export const SCREEN_PREVIEW_BARS = [48, 76, 92, 65, 84, 58, 95, 72];
