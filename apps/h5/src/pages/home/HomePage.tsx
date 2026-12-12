import { Button, Card, Spinner } from "@heroui/react";
import { useState } from "react";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { useGuardianChildren } from "../../shared/hooks/mobile/use-guardian-children";
import { useUnreadCount } from "../../shared/hooks/mobile/use-notifications";
import { useSession } from "../../shared/stores/session";
import { StudentHome } from "../student/components/student-home/StudentHome";
import { SportTaskForm } from "../teacher/components/sport-task-form/SportTaskForm";
import { SportTasks } from "../teacher/components/sport-tasks/SportTasks";
import { TeacherClasses } from "../teacher/components/teacher-classes/TeacherClasses";
import { BindChildForm } from "./components/bind-child-form/BindChildForm";
import { ChildRopeRecords } from "./components/child-rope-records/ChildRopeRecords";
import { ChildSportsToday } from "./components/child-sports-today/ChildSportsToday";
import { ChildSwitcher } from "./components/child-switcher/ChildSwitcher";
import { MyChildren } from "./components/my-children/MyChildren";
import "./HomePage.css";

/**
 * 首页（T-213 家长部分）：家长身份看切换孩子、绑定与我的孩子；
 * 其他身份骨架保持不变，正式首页在 T-214 补齐（学生与教师页）。
 */
export function HomePage() {
  const identity = useSession((s) => s.currentIdentity);
  const clearSession = useSession((s) => s.clearSession);
  const unread = useUnreadCount();
  const query = useGuardianChildren();
  const [showBind, setShowBind] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (identity?.type === "student") {
    return (
      <MobileShell title="首页" identityType="student" unread={unread}>
        <main className="h5-home-page">
          <StudentHome identity={identity} />
        </main>
      </MobileShell>
    );
  }

  if (identity?.type === "teacher") {
    return (
      <MobileShell title="首页" identityType="teacher" unread={unread}>
        <main className="h5-home-page">
          <TeacherClasses onOpenClass={() => {}} />
          <section aria-label="布置运动任务">
            <h2 className="h5-home-section-title">布置运动任务</h2>
            <SportTaskForm onCreated={() => {}} />
          </section>
          <section aria-label="我布置的运动任务">
            <h2 className="h5-home-section-title">我布置的运动任务</h2>
            <SportTasks />
          </section>
          <p className="h5-home-hint">
            今日课程待学校接入课表后显示；点上方班级进入学生名单。
          </p>
        </main>
      </MobileShell>
    );
  }

  if (identity?.type !== "parent") {
    return (
      <MobileShell title="首页" identityType={identity?.type} unread={unread}>
        <main className="h5-home-page">
          <Card>
            <Card.Header>
              <Card.Title>移动端首页</Card.Title>
              <Card.Description>
                {identity
                  ? `当前身份：${identity.typeName} · ${identity.orgName}`
                  : "尚未选择身份，正式身份选择页将在登录链路任务中接入。"}
              </Card.Description>
            </Card.Header>
            <Card.Content className="h5-home-actions">
              <Button variant="outline" onPress={() => clearSession()}>
                退出登录
              </Button>
            </Card.Content>
          </Card>
        </main>
      </MobileShell>
    );
  }

  const children = query.data?.items ?? [];
  return (
    <MobileShell title="首页" identityType="parent" unread={unread}>
      <main className="h5-home-page">
        {query.isLoading ? (
          <p className="h5-home-state" role="status">
            <Spinner size="sm" /> 正在加载…
          </p>
        ) : query.isError ? (
          <div className="h5-home-state" role="alert">
            <span>孩子信息加载失败。</span>
            <Button
              variant="secondary"
              size="sm"
              onPress={() => void query.refetch()}
            >
              重试
            </Button>
          </div>
        ) : (
          <>
            <ChildSwitcher
              items={children}
              selectedId={
                children.find((c) => c.studentIndexId === selectedId)
                  ?.studentIndexId ??
                children[0]?.studentIndexId ??
                null
              }
              onSelect={setSelectedId}
            />
            {(() => {
              const selectedChild =
                children.find((c) => c.studentIndexId === selectedId) ??
                children[0];
              return selectedChild ? (
                <>
                  <ChildSportsToday child={selectedChild} />
                  <ChildRopeRecords child={selectedChild} />
                </>
              ) : null;
            })()}
            {children.length === 0 ? (
              <Card>
                <Card.Header>
                  <Card.Title>绑定孩子查看动态</Card.Title>
                  <Card.Description>
                    绑定后可查看孩子的任务完成、成绩与通知。
                  </Card.Description>
                </Card.Header>
              </Card>
            ) : (
              <p className="h5-home-hint">
                已绑定 {children.length} 位孩子，切换顶部卡片查看不同孩子的
                情况，成绩在“成绩”页查看。
              </p>
            )}
            <MyChildren items={children} onAdd={() => setShowBind((v) => !v)} />
            {showBind ? (
              <BindChildForm
                onBound={() => {
                  setShowBind(false);
                  void query.refetch();
                }}
              />
            ) : null}
          </>
        )}
      </main>
    </MobileShell>
  );
}
