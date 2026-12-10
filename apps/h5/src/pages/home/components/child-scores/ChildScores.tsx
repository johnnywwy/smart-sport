import { Card } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import "./ChildScores.css";

const STATUS_NAMES: Record<GuardianChild["status"], string> = {
  studying: "在读",
  graduated: "已毕业（只读）",
  transferred_out: "已转出（只读）",
};

/**
 * 选中孩子的成绩与趋势（T-213）：成绩模块尚未建，无真实数据源时显示
 * 空状态，不编造分数；数据源落地后在此接成绩接口展示总分与历次趋势。
 */
export function ChildScores({ child }: { child: GuardianChild }) {
  return (
    <Card>
      <Card.Header>
        <Card.Title>{child.studentName}的成绩</Card.Title>
        <Card.Description>
          {child.schoolName} · {STATUS_NAMES[child.status]}
        </Card.Description>
      </Card.Header>
      <Card.Content>
        <p className="child-scores-empty">
          学校尚未接入体测成绩，接入后将在这里显示总分、等级与历次变化趋势。
        </p>
      </Card.Content>
    </Card>
  );
}
