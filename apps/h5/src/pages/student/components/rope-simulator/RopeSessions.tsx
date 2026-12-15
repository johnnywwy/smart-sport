import { Button, Drawer, Input, Spinner } from "@heroui/react";
import {
  countRopeJumps,
  type RopeMotionSample,
  simulateRopeSamples,
} from "@smart-sport/domain";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useClaimPersonalRope,
  usePersonalRopes,
  useUnbindPersonalRope,
} from "../../../../shared/hooks/mobile/use-personal-rope";
import {
  subscribeRopeSession,
  useReportRopeTelemetry,
  useStudentRopeSessions,
} from "../../../../shared/hooks/mobile/use-rope-student";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { useSession } from "../../../../shared/stores/session";
import "./RopeSessions.css";

const SESSION_STATUS_LABELS: Record<string, string> = {
  draft: "待开赛",
  ready: "准备就绪",
  running: "进行中",
  paused: "已暂停",
  finished: "已结束",
  locked: "已锁定",
};

const MODE_OPTIONS = [
  { id: "countdown_60", label: "1分钟定时", seconds: 60 },
  { id: "countdown_120", label: "2分钟耐力", seconds: 120 },
  { id: "free", label: "自由跳", seconds: 0 },
] as const;

type PracticeMode = (typeof MODE_OPTIONS)[number];

function formatTimer(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * 学生跳绳主控页（1:1 还原设计稿方案 B Tab 1 + device-sheet 弹窗，接真实 T-234 场次/上报/个人绳接口）：
 * 1. 自购跳绳状态卡（点击「管理 / 去绑定」弹毛玻璃底部抽屉）；
 * 2. 纯翠绿「手机模拟跳绳 / 作业打卡」Hero 卡（三段模式、大数字计数、开始/暂停、结束并上报）；
 * 3. 班级跳绳场次白卡（点击「参与」切换当前上报场次）。
 */
export function RopeSessions() {
  const identity = useSession((s) => s.currentIdentity);
  const sessions = useStudentRopeSessions();
  const personalRopes = usePersonalRopes();
  const claimMutation = useClaimPersonalRope();
  const unbindMutation = useUnbindPersonalRope();
  const report = useReportRopeTelemetry();

  const items = sessions.data?.items ?? [];
  const myRopes = personalRopes.data?.items ?? [];
  const primaryRope = myRopes[0] ?? null;

  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const activeSession =
    items.find((item) => item.id === selectedSessionId) ??
    items.find((item) => item.canReport) ??
    items[0] ??
    null;

  const [mode, setMode] = useState<PracticeMode>(MODE_OPTIONS[0]);
  const [running, setRunning] = useState(false);
  const [jumps, setJumps] = useState(0);
  const [trips, setTrips] = useState(0);
  const [seconds, setSeconds] = useState<number>(MODE_OPTIONS[0].seconds);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [ropeCode, setRopeCode] = useState("");
  const [bindErr, setBindErr] = useState<string | null>(null);

  const samplesRef = useRef<RopeMotionSample[]>([]);
  const timerRef = useRef<number | null>(null);
  const motionCleanupRef = useRef<(() => void) | null>(null);
  const startedAtRef = useRef(0);
  const seqRef = useRef(0);

  const notify = (message: string, title = "操作成功") =>
    useApiEvents.getState().notifySuccess(message, title);

  const stopTimer = useCallback(() => {
    motionCleanupRef.current?.();
    motionCleanupRef.current = null;
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => stopTimer, [stopTimer]);

  useEffect(() => {
    if (!running || !identity || !activeSession?.canReport) return;
    return subscribeRopeSession({
      schoolId: identity.orgId,
      sessionId: activeSession.id,
      onEvent: (event) => {
        const e = event as { type?: string; command?: string };
        if (
          e.type === "control" &&
          (e.command === "STOP" || e.command === "PAUSE")
        ) {
          stopTimer();
          setRunning(false);
        }
      },
    });
  }, [running, identity, activeSession, stopTimer]);

  const flushReport = async (
    nextJumps: number,
    nextTrips: number,
    durationSec: number,
  ) => {
    if (!identity || !activeSession?.canReport || !activeSession.studentId) {
      return false;
    }
    try {
      await report({
        schoolId: identity.orgId,
        sessionId: activeSession.id,
        studentId: activeSession.studentId,
        jumps: nextJumps,
        trips: nextTrips,
        durationSec,
      });
      return true;
    } catch {
      return false;
    }
  };

  const selectMode = (next: PracticeMode) => {
    stopTimer();
    setRunning(false);
    setMode(next);
    setSeconds(next.seconds);
    setJumps(0);
    setTrips(0);
    samplesRef.current = [];
  };

  const toggleRun = () => {
    if (running) {
      stopTimer();
      setRunning(false);
      return;
    }
    setRunning(true);
    startedAtRef.current = Date.now();
    seqRef.current = 0;

    let sensorOk = false;
    const onMotion = (ev: DeviceMotionEvent) => {
      const a = ev.accelerationIncludingGravity;
      if (!a || a.x == null || a.y == null || a.z == null) return;
      sensorOk = true;
      const magnitude = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z) / 9.81;
      samplesRef.current.push({ magnitude, dtMs: 50 });
    };
    window.addEventListener("devicemotion", onMotion);
    motionCleanupRef.current = () =>
      window.removeEventListener("devicemotion", onMotion);

    const demo = simulateRopeSamples({ rpm: 120, durationSec: 3600 });
    let demoIndex = 0;
    timerRef.current = window.setInterval(() => {
      if (!sensorOk) {
        const chunk = demo.slice(demoIndex, demoIndex + 10);
        demoIndex += 10;
        samplesRef.current.push(...chunk);
      }
      const full = countRopeJumps(samplesRef.current, { minIntervalMs: 100 });
      setJumps(full.jumps);
      setTrips(full.trips);
      setSeconds((prev) =>
        mode.id === "free" ? prev + 1 : Math.max(0, prev - 1),
      );
      seqRef.current += 1;
      if (seqRef.current % 4 === 0) {
        const elapsed = Math.max(
          1,
          Math.floor((Date.now() - startedAtRef.current) / 1000),
        );
        void flushReport(full.jumps, full.trips, elapsed);
      }
    }, 650);
  };

  const finishAndReport = async () => {
    stopTimer();
    setRunning(false);
    const finalJumps = jumps;
    const durationSec = Math.max(
      1,
      startedAtRef.current > 0
        ? Math.floor((Date.now() - startedAtRef.current) / 1000)
        : mode.seconds || 60,
    );
    if (finalJumps <= 0) {
      notify("请先点击「▶ 开始跳绳」后再结束上报", "提示");
      return;
    }
    const synced = await flushReport(finalJumps, trips, durationSec);
    if (synced) {
      notify(`已上报 ${finalJumps} 次跳绳记录，同步至班级场次与家长端！`);
      void sessions.refetch();
    } else {
      notify(
        `本轮练习已完成 ${finalJumps} 次（当前场次未开赛，待老师发令后自动同步成绩）`,
        "练习完成",
      );
    }
    setJumps(0);
    setTrips(0);
    setSeconds(mode.seconds);
    samplesRef.current = [];
  };

  const handleBind = async () => {
    const code = ropeCode.trim();
    if (code.length < 2) {
      setBindErr("请输入至少 2 位跳绳编号");
      return;
    }
    setBindErr(null);
    try {
      await claimMutation.mutateAsync({ code });
      setRopeCode("");
      setSheetOpen(false);
      notify(`已绑定个人自购跳绳 ${code}`);
    } catch (e) {
      setBindErr(e instanceof Error ? e.message : "绑定失败，请重试");
    }
  };

  const handleUnbind = async (deviceId: string, version: number) => {
    setBindErr(null);
    try {
      await unbindMutation.mutateAsync({ deviceId, version });
      notify("已解绑自购跳绳");
    } catch (e) {
      setBindErr(e instanceof Error ? e.message : "解绑失败，请重试");
    }
  };

  return (
    <section className="rope-sessions-wrap" aria-label="智能跳绳">
      <div className="rope-device-card">
        <div className="rope-device-left">
          <span className="rope-device-icon" aria-hidden="true">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.9}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8.288 15.038a5.25 5.25 0 017.424 0M5.106 11.856c3.807-3.808 9.98-3.808 13.788 0M1.924 8.674c5.565-5.565 14.587-5.565 20.152 0M12.53 18.22l-.53.53-.53-.53a.75.75 0 011.06 0z"
              />
            </svg>
          </span>
          <div className="rope-device-meta">
            <strong>
              {primaryRope ? primaryRope.deviceSn : "未绑定自购跳绳"}
            </strong>
            <span className={primaryRope ? "rope-device-ok" : undefined}>
              {primaryRope
                ? `个人专属绳${primaryRope.battery != null ? ` · 电量 ${primaryRope.battery}%` : ""}`
                : "点击右侧输入编号绑定"}
            </span>
          </div>
        </div>
        <Button
          variant="ghost"
          className="rope-device-btn"
          onPress={() => {
            setBindErr(null);
            setSheetOpen(true);
          }}
        >
          {primaryRope ? "管理" : "去绑定"}
        </Button>
      </div>

      <div className="rope-sim-hero">
        <div className="rope-sim-hero-top">
          <span>
            {activeSession
              ? `当前场次：${activeSession.title}`
              : "手机模拟跳绳 / 作业打卡"}
          </span>
          <span className="rope-sim-mode-badge">{mode.label}</span>
        </div>

        <div
          className="rope-sim-modes"
          role="tablist"
          aria-label="跳绳练习模式"
        >
          {MODE_OPTIONS.map((item) => (
            <Button
              key={item.id}
              variant="ghost"
              aria-pressed={mode.id === item.id}
              className={
                mode.id === item.id
                  ? "rope-sim-mode rope-sim-mode--active"
                  : "rope-sim-mode"
              }
              onPress={() => selectMode(item)}
            >
              {item.label}
            </Button>
          ))}
        </div>

        <div className="rope-sim-counter">
          <strong className="tabular-nums">{jumps}</strong>
          <span>
            {running ? "跳绳同步计数中" : "准备就绪"} · {formatTimer(seconds)}
          </span>
        </div>

        <div className="rope-sim-actions">
          <Button
            variant="ghost"
            className="rope-sim-btn rope-sim-btn--primary"
            onPress={toggleRun}
          >
            {running ? "暂停计时" : "▶ 开始跳绳"}
          </Button>
          <Button
            variant="ghost"
            className="rope-sim-btn rope-sim-btn--ghost"
            onPress={() => void finishAndReport()}
          >
            结束并上报
          </Button>
        </div>
      </div>

      <section className="rope-session-card" aria-label="班级跳绳场次">
        <div className="rope-session-card-head">
          <h3>班级跳绳场次</h3>
          <span>点进参与模拟上报</span>
        </div>
        {sessions.isLoading ? (
          <p role="status" className="rope-sessions-state">
            <Spinner size="sm" /> 正在加载跳绳场次…
          </p>
        ) : sessions.isError ? (
          <div className="rope-sessions-state" role="alert">
            <span>跳绳场次加载失败。</span>
            <Button
              variant="secondary"
              size="sm"
              onPress={() => void sessions.refetch()}
            >
              重试
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="rope-sessions-empty">
            当前暂无班级跳绳场次，可直接在上方开始手机模拟练习。
          </p>
        ) : (
          <div className="rope-session-list">
            {items.map((item) => {
              const isSelected = activeSession?.id === item.id;
              return (
                <Button
                  key={item.id}
                  variant="ghost"
                  className="rope-session-row"
                  onPress={() => {
                    setSelectedSessionId(item.id);
                    notify(`已进入场次：${item.title}，可直接上方开始跳绳上报`);
                  }}
                >
                  <span className="rope-session-row-main">
                    <strong>{item.title}</strong>
                    <span>
                      {SESSION_STATUS_LABELS[item.status] ?? item.status}
                      {item.myRecord ? ` · 已跳 ${item.myRecord.jumps} 次` : ""}
                    </span>
                  </span>
                  <span
                    className={
                      isSelected
                        ? "rope-session-pill rope-session-pill--active"
                        : "rope-session-pill"
                    }
                  >
                    {isSelected ? "当前" : "参与"}
                  </span>
                </Button>
              );
            })}
          </div>
        )}
      </section>

      <Drawer isOpen={sheetOpen} onOpenChange={setSheetOpen}>
        <Drawer.Backdrop variant="blur">
          <Drawer.Content placement="bottom">
            <Drawer.Dialog className="rope-device-sheet">
              <Drawer.Handle />
              <Drawer.Header className="rope-device-sheet-head">
                <div className="rope-device-sheet-head-row">
                  <div>
                    <Drawer.Heading className="rope-device-sheet-title">
                      绑定个人自购跳绳
                    </Drawer.Heading>
                    <p className="rope-device-sheet-sub">
                      输入绳柄 SN 绑定，蓝牙直连扫描即将上线
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="rope-device-sheet-close"
                    onPress={() => setSheetOpen(false)}
                  >
                    关闭
                  </Button>
                </div>
              </Drawer.Header>
              <Drawer.Body className="rope-device-sheet-body">
                {myRopes.map((rope) => (
                  <div key={rope.id} className="rope-device-bound-row">
                    <div>
                      <strong>{rope.deviceSn}</strong>
                      <span>
                        个人专属绳
                        {rope.battery != null ? ` · 电量 ${rope.battery}%` : ""}
                      </span>
                    </div>
                    {rope.allowedActions.includes("unbind") ? (
                      <Button
                        variant="ghost"
                        className="rope-device-unbind"
                        isDisabled={unbindMutation.isPending}
                        onPress={() => void handleUnbind(rope.id, rope.version)}
                      >
                        解绑
                      </Button>
                    ) : null}
                  </div>
                ))}
                <div className="rope-device-input-row">
                  <Input
                    aria-label="自购跳绳编号"
                    placeholder="输入绳柄编号如 SmartRope-S2 #9021"
                    className="rope-device-input"
                    value={ropeCode}
                    onChange={(e) => setRopeCode(e.target.value)}
                  />
                  <Button
                    variant="ghost"
                    className="rope-device-confirm"
                    isDisabled={claimMutation.isPending}
                    onPress={() => void handleBind()}
                  >
                    绑定
                  </Button>
                </div>
                {bindErr ? (
                  <p className="rope-device-err" role="alert">
                    {bindErr}
                  </p>
                ) : null}
                <Button
                  variant="ghost"
                  className="rope-device-ble"
                  onPress={() =>
                    notify(
                      "「蓝牙自动扫描配对」正在开发中，敬请期待",
                      "敬请期待",
                    )
                  }
                >
                  📡 扫描附近蓝牙跳绳（敬请期待）
                </Button>
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </section>
  );
}
