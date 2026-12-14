import { Button } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import { useNavigate } from "react-router";
import { usePersonalRopes } from "../../../../shared/hooks/mobile/use-personal-rope";
import { useStudentRopeRecords } from "../../../../shared/hooks/mobile/use-rope-student";
import { useStudentToday } from "../../../../shared/hooks/mobile/use-student-sports";
import { TodayTasks } from "../today-tasks/TodayTasks";
import "./StudentHome.css";

/**
 * 学生首页（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 纯翡翠绿今日跳绳作业进度 Hero（含琥珀进度条、自购绳状态与立即去跳绳按钮）+ 双列白卡 KPI（本周运动天数 / 单场最高跳绳）+ 最近跳绳记录与今日任务。
 */
export function StudentHome({ identity }: { identity: IdentitySummary }) {
  const navigate = useNavigate();
  const today = useStudentToday();
  const ropeRecords = useStudentRopeRecords(1);
  const personalRopes = usePersonalRopes();

  const weekDays = today.data?.weekSportDays ?? 0;
  const tasks = today.data?.items ?? [];
  const doneCount = tasks.filter((t) => t.completed).length;
  const pct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  const records = ropeRecords.data?.items ?? [];
  const bestJumps =
    records.length > 0 ? Math.max(...records.map((r) => r.jumps)) : 0;
  const myRope = personalRopes.data?.items[0];

  return (
    <div className="student-home">
      <section className="student-home-hero" aria-label="今日跳绳作业进度">
        <div className="student-home-hero-top">
          <div>
            <p className="student-home-hero-sub">
              {identity.orgName} · 今日跳绳作业
            </p>
            <h2>
              {tasks.length > 0
                ? `已完成 ${doneCount} / ${tasks.length} 项跳绳任务`
                : "今日暂无下发跳绳作业"}
            </h2>
          </div>
          <span className="student-home-hero-pill">
            {doneCount}/{tasks.length} 项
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
            onPress={() => void navigate("/profile")}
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

      {tasks.length > 0 ? (
        <section className="student-home-section-card" aria-label="今日任务">
          <div className="student-home-section-head">
            <h3>今日作业</h3>
          </div>
          <TodayTasks />
        </section>
      ) : null}
    </div>
  );
}
