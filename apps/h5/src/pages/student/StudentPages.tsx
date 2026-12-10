import { Card } from "@heroui/react";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import { useSession } from "../../shared/stores/session";
import { StudentHome } from "./components/student-home/StudentHome";
import { StudentScores } from "./components/student-scores/StudentScores";
import { StudentSports } from "./components/student-sports/StudentSports";
import "./StudentPages.css";

/** 学生首页（T-214）：问候与班级来自本人身份，其余待运动与成绩模块接入。 */
export function StudentHomePage() {
  const identity = useSession((s) => s.currentIdentity);
  return (
    <MobileShell title="首页" identityType={identity?.type}>
      <PullRefresh onRefresh={async () => {}}>
        <main className="student-page">
          {identity ? (
            <StudentHome identity={identity} />
          ) : (
            <Card>
              <Card.Header>
                <Card.Title>尚未选择身份</Card.Title>
                <Card.Description>请先登录并选择学生身份。</Card.Description>
              </Card.Header>
            </Card>
          )}
        </main>
      </PullRefresh>
    </MobileShell>
  );
}

/** 学生运动页（T-214）：项目入口框架，记录列表待运动模块接入。 */
export function StudentSportsPage() {
  const identity = useSession((s) => s.currentIdentity);
  return (
    <MobileShell title="运动" identityType={identity?.type}>
      <PullRefresh onRefresh={async () => {}}>
        <main className="student-page">
          <StudentSports />
        </main>
      </PullRefresh>
    </MobileShell>
  );
}

/** 学生成绩页（T-214）：成绩框架，无数据源时空状态。 */
export function StudentScoresPage() {
  const identity = useSession((s) => s.currentIdentity);
  return (
    <MobileShell title="成绩" identityType={identity?.type}>
      <PullRefresh onRefresh={async () => {}}>
        <main className="student-page">
          <StudentScores />
        </main>
      </PullRefresh>
    </MobileShell>
  );
}
