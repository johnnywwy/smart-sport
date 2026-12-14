import { Button, Spinner } from "@heroui/react";
import { type IdentitySummary, scoreLevelLabels } from "@smart-sport/contracts";
import { useNavigate } from "react-router";
import { useCurrentCalendar } from "../../../../shared/hooks/mobile/use-current-calendar";
import { useMyScoreSummary } from "../../../../shared/hooks/mobile/use-scores";
import { useStudentToday } from "../../../../shared/hooks/mobile/use-student-sports";
import { TodayTasks } from "../today-tasks/TodayTasks";
import "./StudentHome.css";

/**
 * 学生首页（1:1 还原设计稿方案 B）：
 * 翡翠绿今日作业进度 Hero 卡（含琥珀进度条与立即去跳绳按钮）+ 双列白卡 KPI（带琥珀小标签）+ 今日任务白卡。
 */
export function StudentHome({ identity }: { identity: IdentitySummary }) {
  const navigate = useNavigate();
  const today = useStudentToday();
  const weekDays = today.data?.weekSportDays ?? 0;
  const tasks = today.data?.items ?? [];
  const doneCount = tasks.filter((t) => t.completed).length;
  const pct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;
  const calendar = useCurrentCalendar();
  const scoreSummary = useMyScoreSummary(calendar.data?.academicYear?.id);

  return (
    <div className="student-home">
      <section className="student-home-hero" aria-label="今日体育作业进度">
        <div className="student-home-hero-top">
          <div>
            <p className="student-home-hero-sub">
              {identity.orgName} · 今日体育作业
            </p>
            <h2>
              {tasks.length > 0
                ? `已完成 ${doneCount} / ${tasks.length} 项运动任务`
                : "今日暂无下发作业"}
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
          <span className="student-home-hero-sub">
            支持智能跳绳计次与运动打卡
          </span>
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
        <div className="student-home-kpi">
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
            {weekDays > 0 ? "连续打卡中" : "今天开始打卡"}
          </span>
        </div>

        <Button
          variant="ghost"
          className="student-home-kpi"
          onPress={() => void navigate("/student-scores")}
        >
          <span className="student-home-kpi-label">最近体测等级</span>
          {calendar.isPending || scoreSummary.isPending ? (
            <p className="student-home-empty">
              <Spinner size="sm" />
            </p>
          ) : scoreSummary.data && scoreSummary.data.totalScore !== null ? (
            <p className="student-home-kpi-val">
              {scoreSummary.data.totalScore}
              <small>
                {scoreSummary.data.level
                  ? scoreLevelLabels[scoreSummary.data.level]
                  : "分"}
              </small>
            </p>
          ) : (
            <p className="student-home-kpi-val">—</p>
          )}
          <span className="student-home-kpi-chip">查看明细 →</span>
        </Button>
      </div>

      <section className="student-home-section-card" aria-label="今日任务">
        <div className="student-home-section-head">
          <h3>今日任务</h3>
        </div>
        <TodayTasks />
      </section>
    </div>
  );
}
