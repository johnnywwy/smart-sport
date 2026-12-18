import { useEffect, useMemo, useState } from "react";
import { ScreenLive } from "./components/screen-live/ScreenLive";
import { ScreenPk } from "./components/screen-pk/ScreenPk";
import { useCountdownSound } from "./hooks/use-countdown-sound";
import { useScreenStream } from "./hooks/use-screen-stream";
import {
  applyRemote,
  type ScreenLayout,
  type ScreenView,
  sessionStatusLabel,
} from "./screen-state";
import "./ScreenPage.css";

/**
 * 独立免登投屏大屏（T-237，spec 20 §4.4）：不套后台布局、不需要登录。
 *
 * 一体机打开 /screen → waiting 流显示 6 位投屏码（5 分钟）→ 老师手机扫码/输码授权
 * → 服务端经同一条 waiting 流推 authorized 事件带回 screen_token → 大屏改连正式流
 * 显示脱敏快照（只有计数与班级展示名）。视图/排版/音效与 START/PAUSE/STOP 由老师
 * 手机遥控；收到 revoked（下课/断开/锁定）立即清令牌退回待机。
 * 令牌存 sessionStorage（仅本标签页），刷新可续连；不写 localStorage。
 */
export function ScreenPage() {
  const [view, setView] = useState<ScreenView>("live");
  const [layout, setLayout] = useState<ScreenLayout>("bubble");
  const [soundOn, setSoundOn] = useState(true);
  const beep = useCountdownSound(soundOn);
  // T-240：场次带 PK 房时，PK 视图改订阅公开聚合流；非 PK 视图仍走普通大屏流。
  const { events } = useScreenStream();
  const pkRoomId = useMemo(() => {
    const snap = [...events].reverse().find((e) => e.type === "snapshot") as
      | Extract<(typeof events)[number], { type: "snapshot" }>
      | undefined;
    return snap?.session.pkRoomId ?? null;
  }, [events]);
  const pkStream = useScreenStream(pkRoomId, {
    enabled: Boolean(pkRoomId) && (view === "pk" || view === "podium"),
  });
  const pkRoom = useMemo(() => {
    const pkEvent = [...pkStream.events]
      .reverse()
      .find((e) => e.type === "pk-snapshot" || e.type === "pk-room") as
      | Extract<
          (typeof pkStream.events)[number],
          { type: "pk-snapshot" | "pk-room" }
        >
      | undefined;
    return pkEvent?.room ?? null;
  }, [pkStream.events]);

  const waiting = useMemo(
    () =>
      [...events].reverse().find((e) => e.type === "waiting") as
        | Extract<(typeof events)[number], { type: "waiting" }>
        | undefined,
    [events],
  );
  const snapshot = useMemo(
    () =>
      [...events].reverse().find((e) => e.type === "snapshot") as
        | Extract<(typeof events)[number], { type: "snapshot" }>
        | undefined,
    [events],
  );
  const revoked = events.some((e) => e.type === "revoked");

  // 遥控事件实时应用，START 触发倒计时音效。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只对最新一条事件反应
  useEffect(() => {
    const last = events[events.length - 1];
    if (!last) return;
    if (last.type === "remote") {
      setView((v) => applyRemote(v, layout, soundOn, last).view);
      setLayout((l) => applyRemote(view, l, soundOn, last).layout);
      setSoundOn((s) => applyRemote(view, layout, s, last).soundOn);
      beep(last.command);
    }
    // 只对新增事件反应，events 数组变化即最新一条。
  }, [events]);

  if (revoked || !snapshot) {
    const pairCode = waiting?.pairCode;
    return (
      <main className="screen-page screen-page--waiting">
        <div className="screen-waiting-card">
          <span className="screen-waiting-badge">
            <span className="screen-waiting-dot" aria-hidden="true" />
            WAITING FOR PAIRING
          </span>
          <h1>智能跳绳竞技投屏</h1>
          <p className="screen-waiting-tip">
            请老师用手机 H5 扫码或输入下方 6 位投屏码配对大屏
          </p>
          {pairCode ? (
            <p className="screen-pair-code" title="投屏码">
              {pairCode}
            </p>
          ) : (
            <p className="screen-waiting-tip" role="status">
              正在申请投屏码…
            </p>
          )}
          {waiting?.expiresAt ? (
            <p className="screen-waiting-tip">
              投屏码有效期内可重复使用，配对成功后自动进入赛场画面
            </p>
          ) : null}
          <p className="screen-waiting-sub">
            下课或锁定成绩后大屏自动退回此待机页 · 全程脱敏不展示姓名与学号
          </p>
        </div>
      </main>
    );
  }

  const session = snapshot.session;
  const statusClass =
    session.status === "running"
      ? "screen-status screen-status--running"
      : session.status === "finished" || session.status === "locked"
        ? "screen-status screen-status--finished"
        : "screen-status";

  return (
    <main className="screen-page">
      <header className="screen-header">
        <div className="screen-header-left">
          <span className="screen-live-pill">LIVE</span>
          <h1>{session.title}</h1>
          <span className="screen-class-badge">
            {session.classNames.join("、") || "课堂"}
          </span>
        </div>
        <span className={statusClass}>
          {sessionStatusLabel(session.status)}
        </span>
      </header>
      <div className="screen-main">
        {view === "pk" || view === "podium" ? (
          pkRoom ? (
            <ScreenPk room={pkRoom} forcePodium={view === "podium"} />
          ) : (
            <section aria-label="PK 对决" className="screen-podium">
              <div className="screen-attendance-banner">
                <p>正在连接 PK 房间聚合流…</p>
              </div>
              <ScreenLive session={session} layout={layout} />
            </section>
          )
        ) : view === "attendance" ? (
          <section aria-label="考勤领绳" className="screen-attendance">
            <div className="screen-attendance-banner">
              <p>已考勤进度与领绳状态由老师手机端同步，本屏只展示计数进度。</p>
              <p>
                到课 <strong>{session.students.length}</strong> 人 · 已上报{" "}
                <strong>
                  {session.students.filter((s) => s.durationSec > 0).length}
                </strong>{" "}
                人
              </p>
            </div>
            <ScreenLive session={session} layout={layout} />
          </section>
        ) : (
          <ScreenLive session={session} layout={layout} />
        )}
      </div>
      <footer className="screen-footer">
        <div className="screen-footer-meta">
          <span>视图：{viewLabel(view)}</span>
          <span>排版：{layoutLabel(layout)}</span>
          <span>{soundOn ? "音效开" : "音效关"}</span>
        </div>
        <span>大屏只读 · 不显示姓名与学号</span>
      </footer>
    </main>
  );
}

function viewLabel(view: ScreenView) {
  switch (view) {
    case "attendance":
      return "考勤领绳屏";
    case "pk":
      return "PK 对决屏";
    case "podium":
      return "领奖台屏";
    default:
      return "全班实时屏";
  }
}

function layoutLabel(layout: ScreenLayout) {
  switch (layout) {
    case "spectrum":
      return "频谱柱";
    case "honeycomb":
      return "科幻蜂窝";
    case "cards":
      return "卡片矩阵";
    case "ranking":
      return "排行列表";
    default:
      return "气泡升空";
  }
}
