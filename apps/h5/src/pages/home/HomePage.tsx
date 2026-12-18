import { Button, Card, Spinner } from "@heroui/react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { useGuardianChildren } from "../../shared/hooks/mobile/use-guardian-children";
import { useUnreadCount } from "../../shared/hooks/mobile/use-notifications";
import { useSession } from "../../shared/stores/session";
import { StudentHome } from "../student/components/student-home/StudentHome";
import { TeacherHome } from "../teacher/components/teacher-home/TeacherHome";
import { BindChildForm } from "./components/bind-child-form/BindChildForm";
import { ChildSportsToday } from "./components/child-sports-today/ChildSportsToday";
import { ChildSwitcher } from "./components/child-switcher/ChildSwitcher";
import "./HomePage.css";

/**
 * 移动端首页（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 按当前身份展示教师首页 / 学生首页 / 家长首页。
 */
export function HomePage() {
  const navigate = useNavigate();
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
          <TeacherHome identity={identity} />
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
                  : "尚未选择身份，请先登录选择身份。"}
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

  if (showBind) {
    return (
      <MobileShell
        title="绑定孩子"
        identityType="parent"
        onBack={() => setShowBind(false)}
      >
        <main className="h5-home-page">
          <BindChildForm
            onBound={() => {
              setShowBind(false);
              void query.refetch();
            }}
          />
        </main>
      </MobileShell>
    );
  }

  const children = query.data?.items ?? [];
  const selectedChild =
    children.find((c) => c.studentIndexId === selectedId) ?? children[0];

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
        ) : children.length === 0 ? (
          <div className="h5-home-empty-card">
            <p className="h5-home-section-title">绑定孩子查看跳绳动态</p>
            <p className="h5-home-hint">
              绑定后可查看孩子的每日跳绳作业进度、课堂跳绳记录与通知消息。
            </p>
            <Button variant="primary" onPress={() => setShowBind(true)}>
              + 绑定孩子
            </Button>
          </div>
        ) : (
          <>
            <ChildSwitcher
              items={children}
              selectedId={selectedChild?.studentIndexId ?? null}
              onSelect={setSelectedId}
              onAddChild={() => setShowBind(true)}
            />
            {selectedChild ? (
              <ChildSportsToday
                child={selectedChild}
                onOpenRecords={() => void navigate("/grades")}
              />
            ) : null}
          </>
        )}
      </main>
    </MobileShell>
  );
}
