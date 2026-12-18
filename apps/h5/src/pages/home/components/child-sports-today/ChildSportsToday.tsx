import { Button, Drawer, Input, Spinner } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import { useState } from "react";
import {
  useClaimPersonalRope,
  usePersonalRopes,
  useUnbindPersonalRope,
} from "../../../../shared/hooks/mobile/use-personal-rope";
import { useGuardianRopeRecords } from "../../../../shared/hooks/mobile/use-rope-student";
import { useGuardianToday } from "../../../../shared/hooks/mobile/use-teacher-sports";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./ChildSportsToday.css";

/**
 * 家长首页核心内容（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 纯翡翠绿作业进度 Hero + 双列 KPI（本周运动 / 单场最高）+ 4 项家校服务 + 今日任务与孩子自购跳绳。
 */
export function ChildSportsToday({
  child,
  onOpenRecords,
}: {
  child: GuardianChild;
  onOpenRecords?: () => void;
}) {
  const query = useGuardianToday(child.schoolId, child.studentIndexId);
  const ropeRecords = useGuardianRopeRecords(
    child.schoolId,
    child.studentIndexId,
  );
  const personalRopes = usePersonalRopes(true, child.schoolId);
  const claimMutation = useClaimPersonalRope(child.schoolId);
  const unbindMutation = useUnbindPersonalRope(child.schoolId);
  const [ropeCode, setRopeCode] = useState("");
  const [showRopePanel, setShowRopePanel] = useState(false);
  const [bindFeedback, setBindFeedback] = useState<string | null>(null);

  const handleBind = async () => {
    const code = ropeCode.trim();
    if (code.length < 2) {
      setBindFeedback("请输入或扫描跳绳编号");
      return;
    }
    setBindFeedback(null);
    try {
      await claimMutation.mutateAsync({ code });
      setRopeCode("");
      setBindFeedback(`已为 ${child.studentName} 绑定跳绳 ${code}`);
    } catch (e) {
      setBindFeedback(e instanceof Error ? e.message : "绑定失败，请重试");
    }
  };

  if (query.isLoading) {
    return (
      <p className="child-sports-today-state" role="status">
        <Spinner size="sm" /> 正在加载今日跳绳情况…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="child-sports-today-state" role="alert">
        <span>{child.studentName}的今日运动情况加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => void query.refetch()}
        >
          重试
        </Button>
      </div>
    );
  }

  const data = query.data;
  const items = data?.items ?? [];
  const completedCount = items.filter((i) => i.completed).length;
  const pct =
    items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const records = ropeRecords.data?.items ?? [];
  const bestJumps =
    records.length > 0 ? Math.max(...records.map((r) => r.jumps)) : 0;
  const totalJumps = records.reduce((s, r) => s + r.jumps, 0);

  const comingSoon = (name: string) =>
    useApiEvents
      .getState()
      .notifySuccess(`「${name}」正在开发中，敬请期待`, "敬请期待");

  return (
    <section
      className="child-sports-today"
      aria-label={`${child.studentName}今日跳绳情况`}
    >
      <div className="child-sports-today-hero">
        <div className="child-sports-today-hero-top">
          <span>孩子今日跳绳作业进度</span>
          <span className="child-sports-today-pill">
            {completedCount}/{items.length} 项
          </span>
        </div>
        <h2>
          {items.length > 0
            ? `已完成 ${completedCount} / ${items.length} 项跳绳任务`
            : `${child.studentName}今日暂无下发作业`}
        </h2>
        <div className="child-sports-progress-track" aria-hidden="true">
          <div
            className="child-sports-progress-fill"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="child-sports-today-hero-top">
          <span>本周已运动 {data?.weekSportDays ?? 0} 天</span>
          <span>打卡由孩子本人完成</span>
        </div>
      </div>

      <div className="child-sports-kpi-grid">
        <Button
          variant="ghost"
          className="child-sports-kpi-card"
          onPress={() => onOpenRecords?.()}
        >
          <span className="child-sports-kpi-label">本周运动</span>
          <strong className="child-sports-kpi-val">
            {data?.weekSportDays ?? 0} 天
          </strong>
          <span className="child-sports-kpi-muted">
            累计跳绳 {totalJumps.toLocaleString()} 次 ›
          </span>
        </Button>
        <Button
          variant="ghost"
          className="child-sports-kpi-card"
          onPress={() => onOpenRecords?.()}
        >
          <span className="child-sports-kpi-label">单场最高</span>
          <strong className="child-sports-kpi-val">
            {bestJumps > 0 ? `${bestJumps} 次` : "—"}
          </strong>
          <span className="child-sports-kpi-sub">查看跳绳记录 →</span>
        </Button>
      </div>

      <section className="child-sports-services" aria-label="家校常用服务">
        <Button
          variant="ghost"
          className="child-sports-service-btn"
          onPress={() => setShowRopePanel((v) => !v)}
        >
          <span
            className="child-sports-service-icon child-sports-service-icon--teal"
            aria-hidden="true"
          >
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
                d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085"
              />
            </svg>
          </span>
          <span>自购跳绳</span>
        </Button>

        <Button
          variant="ghost"
          className="child-sports-service-btn"
          onPress={() => onOpenRecords?.()}
        >
          <span
            className="child-sports-service-icon child-sports-service-icon--emerald"
            aria-hidden="true"
          >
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
                d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
              />
            </svg>
          </span>
          <span>跳绳记录</span>
        </Button>

        <Button
          variant="ghost"
          className="child-sports-service-btn"
          onPress={() => comingSoon("在线请假 / 见习申请")}
        >
          <span
            className="child-sports-service-icon child-sports-service-icon--amber"
            aria-hidden="true"
          >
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
                d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m3.75 9v6m3-3H9m1.5-12H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
              />
            </svg>
          </span>
          <span>请假申请</span>
        </Button>

        <Button
          variant="ghost"
          className="child-sports-service-btn"
          onPress={() => comingSoon("家校即时联系老师")}
        >
          <span
            className="child-sports-service-icon child-sports-service-icon--blue"
            aria-hidden="true"
          >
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
                d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z"
              />
            </svg>
          </span>
          <span>联系老师</span>
        </Button>
      </section>

      <Drawer isOpen={showRopePanel} onOpenChange={setShowRopePanel}>
        <Drawer.Backdrop variant="blur">
          <Drawer.Content placement="bottom">
            <Drawer.Dialog className="child-sports-sheet">
              <Drawer.Handle />
              <Drawer.Header className="child-sports-sheet-head">
                <div className="child-sports-sheet-head-row">
                  <div>
                    <Drawer.Heading className="child-sports-sheet-title">
                      {child.studentName} 的自购智能跳绳
                    </Drawer.Heading>
                    <p className="child-sports-sheet-sub">
                      绑定后课外练习自动同步至家长端与教师作业
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="child-sports-sheet-close"
                    onPress={() => setShowRopePanel(false)}
                  >
                    关闭
                  </Button>
                </div>
              </Drawer.Header>
              <Drawer.Body className="child-sports-sheet-body">
                {(personalRopes.data?.items ?? [])
                  .filter(
                    (rope) =>
                      !child.studentId ||
                      rope.ownerStudentId === child.studentId,
                  )
                  .map((rope) => (
                    <div key={rope.id} className="child-sports-bound-row">
                      <div>
                        <strong>{rope.deviceSn}</strong>
                        <span>
                          个人专属绳
                          {rope.battery != null
                            ? ` · 电量 ${rope.battery}%`
                            : ""}
                        </span>
                      </div>
                      {rope.allowedActions.includes("unbind") ? (
                        <Button
                          variant="ghost"
                          className="child-sports-unbind-btn"
                          isDisabled={unbindMutation.isPending}
                          onPress={() =>
                            void unbindMutation.mutateAsync({
                              deviceId: rope.id,
                              version: rope.version,
                            })
                          }
                        >
                          解绑
                        </Button>
                      ) : null}
                    </div>
                  ))}
                <div className="child-sports-rope-bind-row">
                  <Input
                    aria-label="自购跳绳编号"
                    placeholder="输入绳柄编号如 SmartRope-S2 #8801"
                    className="child-sports-rope-input"
                    value={ropeCode}
                    onChange={(e) => setRopeCode(e.target.value)}
                  />
                  <Button
                    variant="ghost"
                    className="child-sports-bind-btn"
                    isDisabled={claimMutation.isPending}
                    onPress={() => void handleBind()}
                  >
                    绑定
                  </Button>
                </div>
                {bindFeedback ? (
                  <p role="status" className="child-sports-rope-feedback">
                    {bindFeedback}
                  </p>
                ) : null}
                <Button
                  variant="ghost"
                  className="child-sports-ble-btn"
                  onPress={() => comingSoon("蓝牙自动扫描配对")}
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
