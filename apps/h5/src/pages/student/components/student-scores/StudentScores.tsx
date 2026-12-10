import { Button, Card, Spinner } from "@heroui/react";
import {
  type StudentScoreSummary,
  scoreLevelLabels,
} from "@smart-sport/contracts";
import { useCurrentCalendar } from "../../../../shared/hooks/mobile/use-current-calendar";
import { useMyScoreSummary } from "../../../../shared/hooks/mobile/use-scores";
import "./StudentScores.css";

/**
 * 学生成绩（T-225）：只展示已发布记录的真实汇总，无已测项目显示
 * “暂无成绩”，不编造 0 分；学年以学校当前学年为准。
 */
export function StudentScores() {
  const calendar = useCurrentCalendar();
  const academicYearId = calendar.data?.academicYear?.id;
  const summary = useMyScoreSummary(academicYearId);
  return (
    <Card>
      <Card.Header>
        <Card.Title>我的成绩</Card.Title>
        <Card.Description>
          {calendar.data?.academicYear
            ? `${calendar.data.academicYear.name} 已发布成绩`
            : "学校接入体测成绩后可查看总分、等级与各项目得分。"}
        </Card.Description>
      </Card.Header>
      <Card.Content>
        {calendar.isPending || summary.isPending ? (
          <p className="student-scores-state">
            <Spinner size="sm" /> 正在加载成绩…
          </p>
        ) : calendar.isError || summary.isError ? (
          <div className="student-scores-state">
            <p>成绩加载失败，请下拉刷新重试。</p>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => {
                void calendar.refetch();
                void summary.refetch();
              }}
            >
              重新加载
            </Button>
          </div>
        ) : !academicYearId || !summary.data ? (
          <p className="student-scores-empty">
            目前还没有可查看的成绩，老师录入并发布后将在这里显示各项目得分与等级。
          </p>
        ) : (
          <ScoreSummaryView summary={summary.data} />
        )}
      </Card.Content>
    </Card>
  );
}

function ScoreSummaryView({ summary }: { summary: StudentScoreSummary }) {
  if (summary.items.length === 0) {
    return (
      <p className="student-scores-empty">
        目前还没有已发布的成绩，老师录入并发布后将在这里显示各项目得分与等级。
      </p>
    );
  }
  return (
    <div className="student-scores-body">
      <div className="student-scores-total">
        <span className="student-scores-total-value">
          {summary.totalScore ?? "—"}
        </span>
        <span className="student-scores-total-meta">
          {summary.level ? scoreLevelLabels[summary.level] : "暂无等级"} · 已测{" "}
          {summary.testedCount} 项
        </span>
      </div>
      <ul className="student-scores-list">
        {summary.items.map((item) => (
          <li key={item.sportItemCode} className="student-scores-row">
            <span className="student-scores-name">{item.sportItemName}</span>
            <span className="student-scores-raw">
              {item.rawValue}
              {item.unit}
            </span>
            <span className="student-scores-score">
              {item.score ?? "—"}
              {item.level ? ` · ${scoreLevelLabels[item.level]}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
