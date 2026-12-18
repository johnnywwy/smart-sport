import type {
  RopeScreenRemoteResult,
  RopeScreenStreamEvent,
} from "@smart-sport/contracts";

/**
 * 免登投屏大屏纯逻辑（T-237，spec 20 §4.4）：只做状态派生与排序，
 * 不发请求、不碰令牌存储。快照已由服务端脱敏（只有计数与班级展示名）。
 */
export type ScreenMode = "waiting" | "live" | "revoked";
export type ScreenView = "attendance" | "live" | "pk" | "podium";
export type ScreenLayout =
  | "bubble"
  | "spectrum"
  | "honeycomb"
  | "cards"
  | "ranking";

export type ScreenStudent = {
  studentId: string;
  jumps: number;
  trips: number;
  durationSec: number;
  syncedScoreId: string | null;
  syncedSubmissionId: string | null;
};

export type ScreenSessionView = {
  id: string;
  title: string;
  status: string;
  serverStartAt: string | null;
  endedAt: string | null;
  classNames: string[];
  students: ScreenStudent[];
};

export const VIEW_OPTIONS: { value: ScreenView; label: string }[] = [
  { value: "attendance", label: "考勤领绳屏" },
  { value: "live", label: "全班实时屏" },
  { value: "pk", label: "PK 对决屏" },
  { value: "podium", label: "领奖台屏" },
];

export const LAYOUT_OPTIONS: { value: ScreenLayout; label: string }[] = [
  { value: "bubble", label: "气泡升空" },
  { value: "spectrum", label: "频谱柱" },
  { value: "honeycomb", label: "科幻蜂窝" },
  { value: "cards", label: "卡片矩阵" },
  { value: "ranking", label: "排行列表" },
];

export function applyRemote(
  view: ScreenView,
  layout: ScreenLayout,
  soundOn: boolean,
  event: Extract<RopeScreenStreamEvent, { type: "remote" }>,
): { view: ScreenView; layout: ScreenLayout; soundOn: boolean } {
  return {
    view: event.view ?? view,
    layout: event.layout ?? layout,
    soundOn: event.soundOn ?? soundOn,
  };
}

export function applyRemoteResult(
  view: ScreenView,
  layout: ScreenLayout,
  soundOn: boolean,
  result: RopeScreenRemoteResult,
): { view: ScreenView; layout: ScreenLayout; soundOn: boolean } {
  return {
    view: result.view ?? view,
    layout: result.layout ?? layout,
    soundOn: result.soundOn ?? soundOn,
  };
}

/** 按次数降序、断绳少者优先；名次只在本页派生，不写回服务端。 */
export function rankStudents(students: readonly ScreenStudent[]) {
  return [...students].sort((a, b) => {
    if (b.jumps !== a.jumps) return b.jumps - a.jumps;
    if (a.trips !== b.trips) return a.trips - b.trips;
    return a.durationSec - b.durationSec;
  });
}

export function totalJumps(students: readonly ScreenStudent[]) {
  return students.reduce((sum, s) => sum + s.jumps, 0);
}

export function sessionStatusLabel(status: string) {
  switch (status) {
    case "draft":
      return "待准备";
    case "ready":
      return "已就绪";
    case "running":
      return "进行中";
    case "paused":
      return "已暂停";
    case "finished":
      return "已结束";
    case "locked":
      return "已锁定";
    default:
      return status;
  }
}

/** START 倒计时音效队列：3、2、1 短鸣后正式开始（WebAudio 在页面层执行）。 */
export function countdownBeeps(command: string): number[] {
  return command === "START" ? [0, 400, 800] : [];
}
