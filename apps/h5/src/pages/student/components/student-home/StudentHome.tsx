import { Button, Drawer, Input } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import { useState } from "react";
import { useNavigate } from "react-router";
import {
  useClaimPersonalRope,
  usePersonalRopes,
  useUnbindPersonalRope,
} from "../../../../shared/hooks/mobile/use-personal-rope";
import { useStudentRopeRecords } from "../../../../shared/hooks/mobile/use-rope-student";
import { useStudentToday } from "../../../../shared/hooks/mobile/use-student-sports";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { formatShanghaiDateTime } from "../today-tasks/TodayTasks";
import "../rope-simulator/RopeSessions.css";
import "./StudentHome.css";

/**
 * 学生首页（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 纯翡翠绿今日跳绳作业进度 Hero（含琥珀进度条、自购绳弹窗与立即去跳绳按钮）+ 双列白卡 KPI（本周运动天数 / 单场最高跳绳）+ 最近跳绳记录。
 */
export function StudentHome({ identity }: { identity: IdentitySummary }) {
  void identity;
  const navigate = useNavigate();
  const today = useStudentToday();
  const ropeRecords = useStudentRopeRecords(1);
  const personalRopes = usePersonalRopes();
  const claimMutation = useClaimPersonalRope();
  const unbindMutation = useUnbindPersonalRope();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [ropeCode, setRopeCode] = useState("");
  const [bindErr, setBindErr] = useState<string | null>(null);

  const weekDays = today.data?.weekSportDays ?? 0;
  const tasks = today.data?.items ?? [];
  const latestTask = tasks[0];
  const doneCount = tasks.filter((t) => t.completed).length;
  const pct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  const records = ropeRecords.data?.items ?? [];
  const bestJumps =
    records.length > 0 ? Math.max(...records.map((r) => r.jumps)) : 0;
  const myRopes = personalRopes.data?.items ?? [];
  const myRope = myRopes[0];

  const notify = (msg: string, title = "操作成功") =>
    useApiEvents.getState().notifySuccess(msg, title);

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

  return (
    <div className="student-home">
      <section className="student-home-hero" aria-label="今日跳绳作业进度">
        <div className="student-home-hero-top">
          <div>
            <p className="student-home-hero-sub">
              {latestTask
                ? `今日跳绳作业 · 截止 ${formatShanghaiDateTime(latestTask.deadline)}`
                : "今日跳绳作业"}
            </p>
            <h2>
              {latestTask
                ? `${latestTask.sportItemName}（≥${latestTask.requirementValue}${latestTask.requirementType === "duration" ? "秒" : "次"}）`
                : "1分钟跳绳自由练习"}
            </h2>
          </div>
          <span className="student-home-hero-pill">
            {doneCount}/{tasks.length || 1} 项
          </span>
        </div>
        <div className="student-home-progress-track" aria-hidden="true">
          <div
            className="student-home-progress-fill"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="student-home-hero-bottom">
          <Button
            variant="ghost"
            className="student-home-hero-device"
            onPress={() => {
              setBindErr(null);
              setSheetOpen(true);
            }}
          >
            {myRope ? myRope.deviceSn : "绑定自购跳绳"}
          </Button>
          <Button
            variant="ghost"
            className="student-home-hero-cta"
            onPress={() => void navigate("/sports")}
          >
            立即去跳绳 →
          </Button>
        </div>
      </section>

      <div className="student-home-row">
        <Button
          variant="ghost"
          className="student-home-kpi"
          onPress={() => void navigate("/student-scores")}
        >
          <span className="student-home-kpi-label">本周运动天数</span>
          {today.isLoading ? (
            <p className="student-home-empty">加载中…</p>
          ) : (
            <p className="student-home-kpi-val">
              {weekDays}
              <small>天</small>
            </p>
          )}
          <span className="student-home-kpi-chip">
            {weekDays > 0 ? "持续打卡中" : "今天开始打卡"}
          </span>
        </Button>

        <Button
          variant="ghost"
          className="student-home-kpi"
          onPress={() => void navigate("/student-scores")}
        >
          <span className="student-home-kpi-label">单场最高跳绳</span>
          <p className="student-home-kpi-val">
            {bestJumps > 0 ? bestJumps : "—"}
            {bestJumps > 0 ? <small>次</small> : null}
          </p>
          <span className="student-home-kpi-chip">
            累计 {records.length} 场 ›
          </span>
        </Button>
      </div>

      <section className="student-home-section-card" aria-label="最近跳绳记录">
        <div className="student-home-section-head">
          <h3>最近跳绳记录</h3>
          <Button
            variant="ghost"
            className="student-home-more-link"
            onPress={() => void navigate("/student-scores")}
          >
            查看全部 ›
          </Button>
        </div>
        {records.length === 0 ? (
          <p className="student-home-empty">
            还没有跳绳记录，去底部「跳绳」参与班级场次或打卡。
          </p>
        ) : (
          <div className="student-home-rec-list">
            {records.slice(0, 3).map((rec) => (
              <div key={rec.id} className="student-home-rec-row">
                <div>
                  <strong>{rec.sessionTitle}</strong>
                  <span>
                    断绳 {rec.trips} 次 · {rec.durationSec} 秒
                  </span>
                </div>
                <span className="student-home-rec-val">{rec.jumps} 次</span>
              </div>
            ))}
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
                        onPress={() =>
                          void unbindMutation
                            .mutateAsync({
                              deviceId: rope.id,
                              version: rope.version,
                            })
                            .then(() => notify("已解绑自购跳绳"))
                        }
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
                    确认绑定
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
    </div>
  );
}
