import { Button } from "@heroui/react";
import type { RolloverView } from "@smart-sport/contracts";
import { useNavigate } from "react-router";
import {
  formatRolloverDate,
  formatRolloverNumber,
  rolloverTotalsText,
} from "../../rollover-state";
import "./RolloverResult.css";

export function RolloverResult({
  view,
  onUndo,
}: {
  view: RolloverView;
  onUndo: () => void;
}) {
  const navigate = useNavigate();
  const rollover = view.rollover;
  const totals = rollover?.summary ?? null;
  const retained = totals?.retained ?? 0;
  const canUndo = rollover?.allowedActions.includes("undo") ?? false;
  return (
    <section className="rollover-result">
      <header className="rollover-result-heading">
        <h1>已升到 {view.targetAcademicYearName ?? "下一学年"}</h1>
        <p className="rollover-result-summary">
          {totals ? rolloverTotalsText(totals) : "升级已完成。"}
        </p>
        {rollover?.undoDeadline && (
          <p className="rollover-result-deadline">
            可在 {formatRolloverDate(rollover.undoDeadline)} 前整体撤回。
          </p>
        )}
      </header>
      <div className="rollover-result-todos">
        <h2>接下来可以</h2>
        <ul className="rollover-result-todo-list">
          <li>
            <span>导入一年级新生</span>
            <Button
              variant="ghost"
              onPress={() => navigate("/m/base/students")}
            >
              去导入
            </Button>
          </li>
          <li>
            <span>给新的一年级安排教师</span>
            <Button
              variant="ghost"
              onPress={() => navigate("/m/base/teachers")}
            >
              去安排
            </Button>
          </li>
          {retained > 0 && (
            <li>
              <span>
                处理留在原年级的 {formatRolloverNumber(retained)} 名学生的班级
              </span>
              <Button
                variant="ghost"
                onPress={() => navigate("/m/base/classes")}
              >
                去处理
              </Button>
            </li>
          )}
        </ul>
      </div>
      <div className="rollover-result-actions">
        <Button variant="secondary" isDisabled={!canUndo} onPress={onUndo}>
          撤回这次升级
        </Button>
      </div>
    </section>
  );
}
