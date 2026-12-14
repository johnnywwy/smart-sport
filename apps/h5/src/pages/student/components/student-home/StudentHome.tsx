import { Button, Card, Spinner } from "@heroui/react";
import { type IdentitySummary, scoreLevelLabels } from "@smart-sport/contracts";
import { useNavigate } from "react-router";
import { useCurrentCalendar } from "../../../../shared/hooks/mobile/use-current-calendar";
import { useMyScoreSummary } from "../../../../shared/hooks/mobile/use-scores";
import { useStudentToday } from "../../../../shared/hooks/mobile/use-student-sports";
import { TodayTasks } from "../today-tasks/TodayTasks";
import "./StudentHome.css";

/**
 * 学生首页（T-214 框架，T-222 接入运动，T-225 接入成绩）：问候与班级来自登录身份；
 * 今日任务与本周运动天数取真实运动接口，最近成绩卡显示当前学年已发布
 * 汇总总分，无数据时只显示空状态，不编造分数。
 */
export function StudentHome({ identity }: { identity: IdentitySummary }) {
  const navigate = useNavigate();
  const today = useStudentToday();
  const weekDays = today.data?.weekSportDays;
  const calendar = useCurrentCalendar();
  const scoreSummary = useMyScoreSummary(calendar.data?.academicYear?.id);
  return (
    <div className="student-home">
      <section className="student-home-hero" aria-label="学生运动概览">
        <div>
          <h2>你好，{identity.orgName}</h2>
          <p>
            {[identity.departmentName, identity.title]
              .filter(Boolean)
              .join(" · ") || "查看你的任务、跳绳与成绩都在这里。"}
          </p>
        </div>
        <div className="student-home-hero-actions">
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void navigate("/sports")}
          >
            去运动与跳绳
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => void navigate("/scores")}
          >
            查看成绩
          </Button>
        </div>
      </section>

      <div className="student-home-row">
        <Card className="student-home-mini">
          <Card.Header>
            <Card.Title>本周运动</Card.Title>
          </Card.Header>
          <Card.Content>
            {today.isLoading ? (
              <p className="student-home-empty">加载中…</p>
            ) : today.isError ? (
              <p className="student-home-empty">
                本周天数加载失败，下拉刷新重试。
              </p>
            ) : (
              <p className="student-home-week">
                <strong>{weekDays ?? 0}</strong> 天
              </p>
            )}
          </Card.Content>
        </Card>
        <Card className="student-home-mini">
          <Card.Header>
            <Card.Title>最近成绩</Card.Title>
          </Card.Header>
          <Card.Content>
            {calendar.isPending || scoreSummary.isPending ? (
              <p className="student-home-empty">
                <Spinner size="sm" /> 加载中…
              </p>
            ) : scoreSummary.isError || calendar.isError ? (
              <p className="student-home-empty">成绩加载失败，下拉刷新重试。</p>
            ) : scoreSummary.data && scoreSummary.data.totalScore !== null ? (
              <p className="student-home-week">
                <strong>{scoreSummary.data.totalScore}</strong> 分
                {scoreSummary.data.level
                  ? ` · ${scoreLevelLabels[scoreSummary.data.level]}`
                  : ""}
              </p>
            ) : (
              <p className="student-home-empty">暂无已发布成绩。</p>
            )}
          </Card.Content>
        </Card>
      </div>

      <Card>
        <Card.Header>
          <Card.Title>今日任务</Card.Title>
        </Card.Header>
        <Card.Content>
          <TodayTasks />
        </Card.Content>
      </Card>
    </div>
  );
}
