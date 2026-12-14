import { Button, Spinner } from "@heroui/react";
import { scoreLevelLabels } from "@smart-sport/contracts";
import { useCurrentCalendar } from "../../../../shared/hooks/mobile/use-current-calendar";
import { useMyScoreSummary } from "../../../../shared/hooks/mobile/use-scores";
import "./StudentScores.css";

/** 学生成绩（1:1 还原设计稿方案 B）：翡翠绿渐变总分头卡 + 白色分项成绩列表。 */
export function StudentScores() {
  const calendar = useCurrentCalendar();
  const academicYearId = calendar.data?.academicYear?.id;
  const summary = useMyScoreSummary(academicYearId);

  if (calendar.isPending || summary.isPending) {
    return (
      <p className="student-scores-state" role="status">
        <Spinner size="sm" /> 正在加载成绩…
      </p>
    );
  }
  if (calendar.isError || summary.isError) {
    return (
      <div className="student-scores-state" role="alert">
        <span>成绩加载失败，请下拉刷新重试。</span>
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
    );
  }

  const data = summary.data;
  return (
    <div className="student-scores-body">
      <div className="student-scores-total">
        <div>
          <p className="student-scores-hero-sub">
            {calendar.data?.academicYear
              ? `${calendar.data.academicYear.name} 体测总分`
              : "当前学年体测总分"}
          </p>
          <span className="student-scores-total-value">
            {data?.totalScore ?? "—"}
          </span>
        </div>
        <span className="student-scores-total-meta">
          {data?.level ? scoreLevelLabels[data.level] : "待发布"} · 已测{" "}
          {data?.testedCount ?? 0} 项
        </span>
      </div>

      {!data || data.items.length === 0 ? (
        <p className="student-scores-empty">
          目前还没有已发布的成绩，老师录入并发布后将在这里显示各项目得分与等级。
        </p>
      ) : (
        <ul className="student-scores-list">
          {data.items.map((item) => (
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
      )}
    </div>
  );
}
