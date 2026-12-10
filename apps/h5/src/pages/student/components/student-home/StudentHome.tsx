import { Card } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import "./StudentHome.css";

/**
 * 学生首页框架（T-214）：问候与班级来自登录身份；今日任务、本周运动天数、
 * 最近成绩与最新通知待运动与成绩模块接入后在此接真实数据，当前显示说明。
 */
export function StudentHome({ identity }: { identity: IdentitySummary }) {
  return (
    <div className="student-home">
      <Card>
        <Card.Header>
          <Card.Title>你好，{identity.orgName}</Card.Title>
          <Card.Description>
            {[identity.departmentName, identity.title]
              .filter(Boolean)
              .join(" · ") || "查看你的任务、运动与成绩都在这里。"}
          </Card.Description>
        </Card.Header>
      </Card>
      <Card>
        <Card.Header>
          <Card.Title>今日任务</Card.Title>
          <Card.Description>
            运动任务模块接入后显示今日任务卡片。
          </Card.Description>
        </Card.Header>
        <Card.Content>
          <p className="student-home-empty">今天暂时没有运动任务。</p>
        </Card.Content>
      </Card>
      <div className="student-home-row">
        <Card className="student-home-mini">
          <Card.Header>
            <Card.Title>本周运动</Card.Title>
          </Card.Header>
          <Card.Content>
            <p className="student-home-empty">待接入运动记录后显示天数。</p>
          </Card.Content>
        </Card>
        <Card className="student-home-mini">
          <Card.Header>
            <Card.Title>最近成绩</Card.Title>
          </Card.Header>
          <Card.Content>
            <p className="student-home-empty">待接入体测成绩后显示。</p>
          </Card.Content>
        </Card>
      </div>
      <Card>
        <Card.Header>
          <Card.Title>最新通知</Card.Title>
        </Card.Header>
        <Card.Content>
          <p className="student-home-empty">消息页会显示老师通知与任务提醒。</p>
        </Card.Content>
      </Card>
    </div>
  );
}
