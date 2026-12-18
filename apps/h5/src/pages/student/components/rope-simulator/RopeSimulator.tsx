import { Button, Spinner } from "@heroui/react";
import {
  countRopeJumps,
  estimateRopeRpm,
  type RopeMotionSample,
  simulateRopeSamples,
} from "@smart-sport/domain";
import { useEffect, useRef, useState } from "react";
import {
  subscribeRopeSession,
  useReportRopeTelemetry,
} from "../../../../shared/hooks/mobile/use-rope-student";
import { useSession } from "../../../../shared/stores/session";
import "./RopeSimulator.css";

type Props = {
  sessionId: string;
  studentId: string | null;
  canReport: boolean;
};

/**
 * 手机模拟跳绳（T-234）：优先用 DeviceMotion 模量序列波峰计次；
 * 拿不到传感器时用演示序列兜底。运行中订阅场次 SSE 收发令，
 * 计数通过既有 telemetry 接口单调上报（服务端取 max，不回退）。
 */
export function RopeSimulator({ sessionId, studentId, canReport }: Props) {
  const identity = useSession((s) => s.currentIdentity);
  const report = useReportRopeTelemetry();
  const [running, setRunning] = useState(false);
  const [jumps, setJumps] = useState(0);
  const [trips, setTrips] = useState(0);
  const [rpm, setRpm] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [usingSensor, setUsingSensor] = useState(false);
  const samplesRef = useRef<RopeMotionSample[]>([]);
  const timerRef = useRef<number | null>(null);
  const seqRef = useRef(0);
  const startedAtRef = useRef(0);

  useEffect(() => {
    if (!running || !identity) return;
    const schoolId = identity.orgId;
    const unsub = subscribeRopeSession({
      schoolId,
      sessionId,
      onEvent: (event) => {
        const e = event as { type?: string; command?: string };
        if (
          e.type === "control" &&
          (e.command === "STOP" || e.command === "PAUSE")
        ) {
          setRunning(false);
        }
      },
    });
    return unsub;
  }, [running, identity, sessionId]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    },
    [],
  );

  const flush = async (
    nextJumps: number,
    nextTrips: number,
    durationSec: number,
  ) => {
    if (!identity || !studentId) return;
    try {
      await report({
        schoolId: identity.orgId,
        sessionId,
        studentId,
        jumps: nextJumps,
        trips: nextTrips,
        durationSec,
      });
    } catch {
      setError("计数上报失败，本地计数保留，稍后重试。");
    }
  };

  const start = () => {
    if (!canReport || !studentId) {
      setError("当前场次不在计时中，不能上报。");
      return;
    }
    setError(null);
    setJumps(0);
    setTrips(0);
    setRpm(0);
    samplesRef.current = [];
    seqRef.current = 0;
    startedAtRef.current = Date.now();
    setRunning(true);
    // 传感器路径：有 DeviceMotion 时喂真实模量；拒绝/缺失则 setUsingSensor(false) 走演示脉冲。
    let sensorOk = false;
    const onMotion = (ev: DeviceMotionEvent) => {
      const a = ev.accelerationIncludingGravity;
      if (!a || a.x == null || a.y == null || a.z == null) return;
      sensorOk = true;
      setUsingSensor(true);
      const magnitude = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z) / 9.81;
      samplesRef.current.push({ magnitude, dtMs: 50 });
    };
    window.addEventListener("devicemotion", onMotion);
    const demo = simulateRopeSamples({ rpm: 120, durationSec: 3600 });
    let demoIndex = 0;
    timerRef.current = window.setInterval(() => {
      if (!sensorOk) {
        setUsingSensor(false);
        const chunk = demo.slice(demoIndex, demoIndex + 10);
        demoIndex += 10;
        samplesRef.current.push(...chunk);
      }
      const durationSec = Math.floor(
        (Date.now() - startedAtRef.current) / 1000,
      );
      const result = countRopeJumps(samplesRef.current.slice(-600), {
        minIntervalMs: 100,
      });
      // 全量重算避免截断丢计数：窗口只用于演示脉冲足够，真实上报以累计序列为准
      const full = countRopeJumps(samplesRef.current, { minIntervalMs: 100 });
      setJumps(full.jumps);
      setTrips(full.trips);
      setRpm(estimateRopeRpm(full.jumps, Math.max(durationSec, 1)));
      void result;
      seqRef.current += 1;
      if (seqRef.current % 2 === 0)
        void flush(full.jumps, full.trips, durationSec);
    }, 500);
    // 保存清理句柄到 ref 供 stop 使用
    (start as unknown as { _cleanup?: () => void })._cleanup = () => {
      window.removeEventListener("devicemotion", onMotion);
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  };

  const stop = () => {
    (start as unknown as { _cleanup?: () => void })._cleanup?.();
    setRunning(false);
    const durationSec = Math.floor((Date.now() - startedAtRef.current) / 1000);
    void flush(jumps, trips, durationSec);
  };

  const manualTap = () => {
    // 手动点击兜底：一次点击记一次跳（演示模式）
    samplesRef.current.push(
      { magnitude: 2.2, dtMs: 50 },
      { magnitude: 1.0, dtMs: 350 },
    );
    const full = countRopeJumps(samplesRef.current, { minIntervalMs: 100 });
    setJumps(full.jumps);
    setTrips(full.trips);
  };

  return (
    <section aria-label="手机模拟跳绳" className="rope-simulator">
      <p className="rope-sim-status" role="status">
        {running
          ? usingSensor
            ? "传感器计次中…"
            : "演示模式计次中…"
          : "未开始"}
        {` · 已跳 ${jumps} 次 · 断绳 ${trips} 次 · 约 ${rpm} 次/分钟`}
      </p>
      {error ? (
        <p className="rope-sim-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="rope-sim-actions">
        {!running ? (
          <Button
            variant="primary"
            size="sm"
            onPress={start}
            isDisabled={!canReport || !studentId}
          >
            开始模拟跳绳
          </Button>
        ) : (
          <Button variant="secondary" size="sm" onPress={stop}>
            结束并上报
          </Button>
        )}
        <Button variant="outline" size="sm" onPress={manualTap}>
          手动点一次（演示兜底）
        </Button>
      </div>
      {running ? <Spinner size="sm" /> : null}
    </section>
  );
}
