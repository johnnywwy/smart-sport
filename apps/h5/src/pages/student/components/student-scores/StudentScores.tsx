import { Card } from "@heroui/react";
import "./StudentScores.css";

/**
 * 学生成绩框架（T-214）：学年切换、总分与等级、各项目成绩及历次趋势待
 * 成绩模块接入后在此展示；当前无真实数据源，显示空状态，不编造分数。
 */
export function StudentScores() {
  return (
    <Card>
      <Card.Header>
        <Card.Title>我的成绩</Card.Title>
        <Card.Description>
          学校接入体测成绩后可查看总分、等级与历次变化。
        </Card.Description>
      </Card.Header>
      <Card.Content>
        <p className="student-scores-empty">
          目前还没有可查看的成绩，老师录入后将在这里显示各项目得分与等级。
        </p>
      </Card.Content>
    </Card>
  );
}
