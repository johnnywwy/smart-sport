import { Button, Spinner } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import { scoreLevelLabels } from "@smart-sport/contracts";
import { useCurrentCalendar } from "../../../../shared/hooks/mobile/use-current-calendar";
import { useGuardianScore } from "../../../../shared/hooks/mobile/use-scores";
import "./ChildScores.css";

const STATUS_NAMES: Record<GuardianChild["status"], string> = {
  studying: "在读",
  graduated: "已毕业（只读）",
  transferred_out: "已转出（只读）",
};

/** 选中孩子的已发布成绩（1:1 还原设计稿方案 B）：翡翠绿渐变总分头卡 + 白色分项成绩卡。 */
export function ChildScores({ child }: { child: GuardianChild }) {
  const calendar = useCurrentCalendar();
  const academicYearId = calendar.data?.academicYear?.id;
  const summary = useGuardianScore(
    child.schoolId,
    child.studentIndexId,
    academicYearId,
  );

  if (calendar.isPending || summary.isPending) {
    return (
      <p className="child-scores-state" role="status">
        <Spinner size="sm" /> 正在加载成绩…
      </p>
    );
  }
  if (calendar.isError || summary.isError) {
    return (
      <div className="child-scores-state" role="alert">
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
    <div className="child-scores-wrap">
      <section className="child-scores-hero" aria-label="孩子体测总分">
        <p className="child-scores-hero-sub">
          {child.studentName}（{child.schoolName}）· 体测总分
        </p>
        <p className="child-scores-hero-score">
          {data?.totalScore ?? "—"}
          <span className="child-scores-hero-level">
            {data?.level ? scoreLevelLabels[data.level] : "待发布"}
          </span>
        </p>
        <p className="child-scores-hero-note">
          {STATUS_NAMES[child.status]}
          {calendar.data?.academicYear
            ? ` · ${calendar.data.academicYear.name}`
            : ""}
          {" · 只展示本人已绑定孩子成绩"}
        </p>
      </section>

      {!data || data.items.length === 0 ? (
        <p className="child-scores-empty">
          学校尚未发布体测成绩，发布后将在这里显示总分、等级与各项目得分。
        </p>
      ) : (
        <ul className="child-scores-list">
          {data.items.map((item) => (
            <li key={item.sportItemCode} className="child-scores-row">
              <span className="child-scores-name">{item.sportItemName}</span>
              <span className="child-scores-raw">
                {item.rawValue}
                {item.unit}
              </span>
              <span className="child-scores-score">
                {item.score ?? "—"}分
                {item.level ? ` · ${scoreLevelLabels[item.level]}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
