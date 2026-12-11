import { Button, Card, Spinner } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import {
  type StudentScoreSummary,
  scoreLevelLabels,
} from "@smart-sport/contracts";
import { useCurrentCalendar } from "../../../../shared/hooks/mobile/use-current-calendar";
import { useGuardianScore } from "../../../../shared/hooks/mobile/use-scores";
import "./ChildScores.css";

const STATUS_NAMES: Record<GuardianChild["status"], string> = {
  studying: "在读",
  graduated: "已毕业（只读）",
  transferred_out: "已转出（只读）",
};

/**
 * 选中孩子的已发布成绩（T-225）：按绑定关系只读真实汇总，
 * 无已测项目时显示空状态，不编造分数。
 */
export function ChildScores({ child }: { child: GuardianChild }) {
  const calendar = useCurrentCalendar();
  const academicYearId = calendar.data?.academicYear?.id;
  const summary = useGuardianScore(
    child.schoolId,
    child.studentIndexId,
    academicYearId,
  );
  return (
    <Card>
      <Card.Header>
        <Card.Title>{child.studentName}的成绩</Card.Title>
        <Card.Description>
          {child.schoolName} · {STATUS_NAMES[child.status]}
          {calendar.data?.academicYear
            ? ` · ${calendar.data.academicYear.name}`
            : ""}
        </Card.Description>
      </Card.Header>
      <Card.Content>
        {calendar.isPending || summary.isPending ? (
          <p className="child-scores-state">
            <Spinner size="sm" /> 正在加载成绩…
          </p>
        ) : calendar.isError || summary.isError ? (
          <div className="child-scores-state">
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
          <p className="child-scores-empty">
            学校尚未发布体测成绩，发布后将在这里显示总分、等级与各项目得分。
          </p>
        ) : (
          <ChildScoreView summary={summary.data} />
        )}
      </Card.Content>
    </Card>
  );
}

function ChildScoreView({ summary }: { summary: StudentScoreSummary }) {
  if (summary.items.length === 0) {
    return (
      <p className="child-scores-empty">
        学校尚未发布体测成绩，发布后将在这里显示总分、等级与各项目得分。
      </p>
    );
  }
  return (
    <div className="child-scores-body">
      <div className="child-scores-total">
        <span className="child-scores-total-value">
          {summary.totalScore ?? "—"}
        </span>
        <span className="child-scores-total-meta">
          {summary.level ? scoreLevelLabels[summary.level] : "暂无等级"} · 已测{" "}
          {summary.testedCount} 项
        </span>
      </div>
      <ul className="child-scores-list">
        {summary.items.map((item) => (
          <li key={item.sportItemCode} className="child-scores-row">
            <span className="child-scores-name">{item.sportItemName}</span>
            <span className="child-scores-raw">
              {item.rawValue}
              {item.unit}
            </span>
            <span className="child-scores-score">
              {item.score ?? "—"}
              {item.level ? ` · ${scoreLevelLabels[item.level]}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
