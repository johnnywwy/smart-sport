import { Button } from "@heroui/react";
import type { RolloverPreview, RolloverView } from "@smart-sport/contracts";
import { rolloverStepSummaries, rolloverSteps } from "../../rollover-state";
import "./RolloverOverview.css";

export function RolloverOverview({
  view,
  preview,
  onStart,
}: {
  view: RolloverView;
  preview: RolloverPreview | undefined;
  onStart: () => void;
}) {
  const currentName = view.currentAcademicYearName ?? "当前学年";
  const targetName = view.targetAcademicYearName ?? "下一学年";
  const canStart = view.targetAcademicYearId !== null;
  const summaries = rolloverStepSummaries(view.checks, preview);
  const failed = view.rollover?.status === "failed";
  return (
    <section className="rollover-overview">
      <header className="rollover-overview-heading">
        <h1>学年升级</h1>
      </header>
      <div className="rollover-overview-card">
        <div className="rollover-overview-copy">
          <p className="rollover-overview-range">
            从 {currentName} 升到 {targetName}
          </p>
          <p className="rollover-overview-hint">
            确认之前不会改动任何数据。升级可以重复执行，不会产生重复数据。
          </p>
          {!canStart && (
            <p className="rollover-overview-warning" role="alert">
              平台还没有为下一学年建好学年学期，请先到“平台管理 →
              学年学期”新建。
            </p>
          )}
          {failed && (
            <p className="rollover-overview-warning" role="alert">
              上次升级未能完成
              {view.rollover?.failureReason
                ? `：${view.rollover.failureReason}`
                : "。"}
              可以重新开始。
            </p>
          )}
        </div>
        <Button onPress={onStart} isDisabled={!canStart}>
          {failed ? "重新开始升级" : "开始升级"}
        </Button>
      </div>
      <ol className="rollover-overview-steps">
        {rolloverSteps.slice(0, 4).map((label, index) => (
          <li key={label} className="rollover-overview-step">
            <span className="rollover-overview-step-no">第 {index + 1} 步</span>
            <span className="rollover-overview-step-label">{label}</span>
            <span className="rollover-overview-step-summary">
              {summaries[index] ?? ""}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
