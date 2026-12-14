import { Button } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { Cell, CellGroup } from "../../shared/components/cell/Cell";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import { useCurrentCalendar } from "../../shared/hooks/mobile/use-current-calendar";
import { useTeacherRopeSessions } from "../../shared/hooks/mobile/use-teacher-rope";
import { useSession } from "../../shared/stores/session";
import { ClassScoreEntry } from "./components/class-score-entry/ClassScoreEntry";
import { ClassStudents } from "./components/class-students/ClassStudents";
import { RopeConsole } from "./components/rope-console/RopeConsole";
import { RopePkConsole } from "./components/rope-pk/RopePkConsole";
import { RopeSessionCreate } from "./components/rope-session-create/RopeSessionCreate";
import { TeacherClasses } from "./components/teacher-classes/TeacherClasses";
import "./TeacherClassesPage.css";

const ROPE_SESSION_STATUS_LABELS: Record<string, string> = {
  draft: "待开赛",
  ready: "准备就绪",
  running: "进行中",
  paused: "已暂停",
  finished: "已结束",
  locked: "已锁定",
};

type SubTab = "classes" | "rope" | "pk";

type OpenClass = {
  kind: "admin" | "teaching";
  classId: string;
  className: string;
};

type OpenRopeSession = {
  sessionId: string;
  classKind: "admin" | "teaching";
  classId: string;
};

/**
 * 教师班级与课堂工作台（T-214 / T-235 / T-239）：
 * 顶部三段胶囊切换：我的班级 / 课堂群控 / 连麦 PK，支持从首页金刚区通过 ?tab= 直达。
 */
export function TeacherClassesPage() {
  const identity = useSession((s) => s.currentIdentity);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get("tab");
  const subTab: SubTab =
    initialTab === "rope" || initialTab === "pk" ? initialTab : "classes";

  const [openClass, setOpenClass] = useState<OpenClass | null>(null);
  const [openRope, setOpenRope] = useState<OpenRopeSession | null>(null);
  const [showCreateSession, setShowCreateSession] = useState(false);
  const schoolId = identity?.orgId ?? "";

  const setSubTab = (next: SubTab) => {
    setSearchParams(next === "classes" ? {} : { tab: next }, { replace: true });
  };

  if (openRope) {
    return (
      <MobileShell title="跳绳课堂群控" identityType={identity?.type}>
        <main className="teacher-classes-page">
          <RopeConsoleSection
            schoolId={schoolId}
            sessionId={openRope.sessionId}
            classKind={openRope.classKind}
            classId={openRope.classId}
            onBack={() => setOpenRope(null)}
          />
        </main>
      </MobileShell>
    );
  }

  if (openClass) {
    return (
      <MobileShell title={openClass.className} identityType={identity?.type}>
        <main className="teacher-classes-page">
          <ClassStudents
            kind={openClass.kind}
            classId={openClass.classId}
            className={openClass.className}
            onBack={() => setOpenClass(null)}
          />
          <TeacherRopeOpenSection
            kind={openClass.kind}
            classId={openClass.classId}
            onOpenRope={(sessionId) =>
              setOpenRope({
                sessionId,
                classKind: openClass.kind,
                classId: openClass.classId,
              })
            }
          />
          <TeacherClassScoreSection
            kind={openClass.kind}
            classId={openClass.classId}
            className={openClass.className}
          />
        </main>
      </MobileShell>
    );
  }

  return (
    <MobileShell title="班级与课堂" identityType={identity?.type}>
      <PullRefresh
        onRefresh={async () => {
          await queryClient.invalidateQueries({ queryKey: ["mobile"] });
        }}
      >
        <main className="teacher-classes-page">
          <div
            className="teacher-classes-seg"
            role="tablist"
            aria-label="教学工作台切换"
          >
            {(
              [
                { id: "classes", label: "我的班级" },
                { id: "rope", label: "课堂群控" },
                { id: "pk", label: "连麦 PK" },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.id}
                variant="ghost"
                className={
                  subTab === tab.id
                    ? "teacher-classes-seg-btn teacher-classes-seg-btn--active"
                    : "teacher-classes-seg-btn"
                }
                onPress={() => setSubTab(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>

          {subTab === "classes" ? (
            <section aria-label="我的任教班级">
              <TeacherClasses
                onOpenClass={(kind, classId, className) =>
                  setOpenClass({ kind, classId, className })
                }
              />
            </section>
          ) : subTab === "rope" ? (
            <>
              <section className="teacher-classes-hero" aria-label="课堂群控">
                <h2>智能跳绳课堂群控</h2>
                <p>
                  建场后支持拍照/点名考勤、扫码或按箱领绳、6
                  位码投屏大屏遥控与一键转存体测成绩。
                </p>
                <div className="teacher-classes-hero-actions">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => setShowCreateSession((v) => !v)}
                  >
                    {showCreateSession ? "收起新建表单" : "+ 新建跳绳场次"}
                  </Button>
                </div>
              </section>
              {showCreateSession ? (
                <div className="teacher-classes-card">
                  <RopeSessionCreate
                    onCreated={(sessionId) => {
                      setShowCreateSession(false);
                      setOpenRope({
                        sessionId,
                        classKind: "admin",
                        classId: "",
                      });
                    }}
                  />
                </div>
              ) : null}
              <section aria-label="本班跳绳场次">
                <div className="teacher-classes-section-head">
                  <h3 className="teacher-classes-section-title">跳绳场次</h3>
                </div>
                <TeacherRopeSessionList
                  onOpenRope={(sessionId, classId) =>
                    setOpenRope({ sessionId, classKind: "admin", classId })
                  }
                />
              </section>
            </>
          ) : (
            <>
              <section
                className="teacher-classes-hero teacher-classes-hero--pk"
                aria-label="跨班连麦 PK"
              >
                <h2>跨班 / 跨校 6 位码连麦 PK</h2>
                <p>
                  发起建房或凭 6 位邀请码应战，支持最多 8
                  班同场竞速；双边就绪后房主统一发令，任一方可随时急停。
                </p>
              </section>
              <TeacherRopePkSection
                schoolId={schoolId}
                onBack={() => setSubTab("classes")}
              />
            </>
          )}
        </main>
      </PullRefresh>
    </MobileShell>
  );
}

/** 连麦 PK 入口（T-239）：本校场次取本人范围内的场次列表，服务端按权限与订阅裁决。 */
function TeacherRopePkSection({
  schoolId,
  onBack,
}: {
  schoolId: string;
  onBack: () => void;
}) {
  const sessions = useTeacherRopeSessions();
  if (sessions.isPending) {
    return <p className="teacher-classes-hint">正在加载跳绳场次…</p>;
  }
  if (sessions.isError) {
    return <p className="teacher-classes-hint">跳绳场次加载失败。</p>;
  }
  return (
    <RopePkConsole
      schoolId={schoolId}
      sessions={sessions.data?.items ?? []}
      onBack={onBack}
    />
  );
}

function RopeConsoleSection({
  schoolId,
  sessionId,
  classKind,
  classId,
  onBack,
}: {
  schoolId: string;
  sessionId: string;
  classKind: "admin" | "teaching";
  classId: string;
  onBack: () => void;
}) {
  const calendar = useCurrentCalendar();
  const academicYearId = calendar.data?.academicYear?.id;
  const semesterId = calendar.data?.semester?.id;
  if (calendar.isPending) {
    return <p className="teacher-classes-hint">正在加载学年学期…</p>;
  }
  if (!academicYearId || !semesterId || !classId) {
    return (
      <p className="teacher-classes-hint">
        学校尚未设置当前学年学期，或尚未选定班级，暂时无法进入群控台。
      </p>
    );
  }
  return (
    <RopeConsole
      schoolId={schoolId}
      sessionId={sessionId}
      classKind={classKind}
      classId={classId}
      calendar={{ academicYearId, semesterId }}
      onBack={onBack}
    />
  );
}

/** 班级页内跳绳入口：列出本人范围内场次，点进群控台；新建场次在课堂群控页签完成。 */
function TeacherRopeOpenSection({
  kind,
  classId,
  onOpenRope,
}: {
  kind: "admin" | "teaching";
  classId: string;
  onOpenRope: (sessionId: string) => void;
}) {
  const sessions = useTeacherRopeSessions();
  const items = (sessions.data?.items ?? []).filter((s) =>
    s.classIds.includes(classId),
  );
  return (
    <section aria-label="跳绳课堂群控">
      <div className="teacher-classes-section-head">
        <h2 className="teacher-classes-section-title">跳绳课堂群控</h2>
      </div>
      {sessions.isPending ? (
        <p className="teacher-classes-hint">正在加载跳绳场次…</p>
      ) : sessions.isError ? (
        <p className="teacher-classes-hint">跳绳场次加载失败。</p>
      ) : items.length === 0 ? (
        <p className="teacher-classes-hint">
          这个班还没有跳绳场次，切到「课堂群控」页签新建一场。
        </p>
      ) : (
        <CellGroup>
          {items.map((s) => (
            <Cell
              key={s.id}
              title={s.title}
              value={ROPE_SESSION_STATUS_LABELS[s.status] ?? s.status}
              description="点进群控台考勤、领绳、投屏遥控"
              onPress={() => onOpenRope(s.id)}
            />
          ))}
        </CellGroup>
      )}
      <p className="teacher-classes-hint">
        班型：{kind === "admin" ? "行政班" : "教学班"}
      </p>
    </section>
  );
}

function TeacherRopeSessionList({
  onOpenRope,
}: {
  onOpenRope: (sessionId: string, classId: string) => void;
}) {
  const sessions = useTeacherRopeSessions();
  const items = sessions.data?.items ?? [];
  if (sessions.isPending)
    return <p className="teacher-classes-hint">正在加载跳绳场次…</p>;
  if (sessions.isError)
    return <p className="teacher-classes-hint">跳绳场次加载失败。</p>;
  if (items.length === 0) {
    return (
      <p className="teacher-classes-hint">
        还没有跳绳场次，点上方「+ 新建跳绳场次」开始。
      </p>
    );
  }
  return (
    <CellGroup>
      {items.map((s) => (
        <Cell
          key={s.id}
          title={s.title}
          value={`${s.recordCount} 条成绩`}
          description={`${ROPE_SESSION_STATUS_LABELS[s.status] ?? s.status} · 到课 ${s.presentCount} 人`}
          onPress={() => onOpenRope(s.id, s.classIds[0] ?? "")}
        />
      ))}
    </CellGroup>
  );
}

function TeacherClassScoreSection({
  kind,
  classId,
  className,
}: {
  kind: "admin" | "teaching";
  classId: string;
  className: string;
}) {
  const calendar = useCurrentCalendar();
  const academicYearId = calendar.data?.academicYear?.id;
  const semesterId = calendar.data?.semester?.id;
  if (calendar.isPending) {
    return (
      <section aria-label="班级成绩录入">
        <div className="teacher-classes-section-head">
          <h2 className="teacher-classes-section-title">成绩录入</h2>
        </div>
        <p className="teacher-classes-hint">正在加载学年学期…</p>
      </section>
    );
  }
  if (!academicYearId || !semesterId) {
    return (
      <section aria-label="班级成绩录入">
        <div className="teacher-classes-section-head">
          <h2 className="teacher-classes-section-title">成绩录入</h2>
        </div>
        <p className="teacher-classes-hint">
          学校尚未设置当前学年学期，暂时无法录入成绩。
        </p>
      </section>
    );
  }
  return (
    <ClassScoreEntry
      kind={kind}
      classId={classId}
      className={className}
      academicYearId={academicYearId}
      semesterId={semesterId}
    />
  );
}
