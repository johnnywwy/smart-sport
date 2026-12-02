import { Button } from "@heroui/react";
import type { RolloverOptions, RolloverPreview } from "@smart-sport/contracts";
import {
  formatRolloverNumber,
  rolloverAssignmentOptions,
  rolloverGraduationOptions,
  rolloverTotalsText,
} from "../../rollover-state";
import "./RolloverConfirm.css";

export function RolloverConfirm({
  targetYearName,
  preview,
  options,
  pending,
  onSubmit,
}: {
  targetYearName: string | null;
  preview: RolloverPreview | undefined;
  options: RolloverOptions;
  pending: boolean;
  onSubmit: () => void;
}) {
  const totals = preview?.totals;
  const graduation = rolloverGraduationOptions.find(
    (item) => item.value === options.graduation,
  );
  const assignment = rolloverAssignmentOptions.find(
    (item) => item.value === options.assignments,
  );
  return (
    <div className="rollover-confirm">
      <p className="rollover-confirm-lead">
        {totals ? rolloverTotalsText(totals) : "正在汇总本次升级的改动…"}
      </p>
      <dl className="rollover-confirm-options">
        <div>
          <dt>不跟着升级的学生</dt>
          <dd>{formatRolloverNumber(options.retained.length)} 人</dd>
        </div>
        <div>
          <dt>毕业生去向</dt>
          <dd>{graduation?.label ?? "只办毕业"}</dd>
        </div>
        <div>
          <dt>任课安排</dt>
          <dd>{assignment?.label ?? "教师跟班走"}</dd>
        </div>
      </dl>
      <div className="rollover-confirm-note">
        <h2>确认后会发生什么</h2>
        <ul>
          <li>
            本校的当前学年切换为 {targetYearName ?? "下一学年"}，
            旧学年的数据变成只读。
          </li>
          <li>
            教师的数据范围跟着任课安排更新：只看任教班级的教师，看到的是新学年的班。
          </li>
          <li>
            升级后 7 天内可以整体撤回；撤回会回到升级前的状态，这 7
            天里在新学年做的调班和任课修改会丢失。
          </li>
          <li>新学年已经有导入或办完的转学时不能撤回。</li>
        </ul>
      </div>
      <div className="rollover-confirm-actions">
        <Button
          onPress={onSubmit}
          isPending={pending}
          isDisabled={pending || !totals}
        >
          完成
        </Button>
      </div>
    </div>
  );
}
