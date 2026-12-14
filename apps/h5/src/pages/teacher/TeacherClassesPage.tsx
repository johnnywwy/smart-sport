import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
import { SportTaskForm } from "./components/sport-task-form/SportTaskForm";
import { SportTasks } from "./components/sport-tasks/SportTasks";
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

type OpenRopePk = {
  active: true;
};

/**
 * 教师班级页（T-214）：只列本人任教的行政班与教学班，点班进学生名单，
 * 并提供跳绳课堂群控与遥控台（T-235）入口：建场后进同一页控场。
 * 名单只展示姓名与学号，证件号与手机号不下发。
 * 点进班级后同页提供成绩录入与已录入回看（T-225 拆出项），
 * 学年学期未设置时只提示，不渲染录入表单。
 */
export function TeacherClassesPage() {
  const identity = useSession((s) => s.currentIdentity);
  const queryClient = useQueryClient();
  const [openClass, setOpenClass] = useState<OpenClass | null>(null);
  const [openRope, setOpenRope] = useState<OpenRopeSession | null>(null);
  const [openPk, setOpenPk] = useState<OpenRopePk | null>(null);
  const schoolId = identity?.orgId ?? "";

  if (openPk) {
    return (
      <MobileShell title="连麦 PK 控场" identityType={identity?.type}>
        <main className="teacher-classes-page">
          <TeacherRopePkSection
            schoolId={schoolId}
            onBack={() => setOpenPk(null)}
          />
        </main>
      </MobileShell>
    );
  }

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
    <MobileShell title="班级" identityType={identity?.type}>
      <PullRefresh
        onRefresh={async () => {
          await queryClient.invalidateQueries({ queryKey: ["mobile"] });
        }}
      >
        <main className="teacher-classes-page">
          <TeacherClasses
            onOpenClass={(kind, classId, className) =>
              setOpenClass({ kind, classId, className })
            }
          />
          <section aria-label="布置运动任务">
            <h2 className="teacher-classes-section-title">布置运动任务</h2>
            <SportTaskForm onCreated={() => {}} />
          </section>
          <section aria-label="我布置的运动任务">
            <h2 className="teacher-classes-section-title">我布置的运动任务</h2>
            <SportTasks />
          </section>
          <section aria-label="跳绳课堂群控">
            <h2 className="teacher-classes-section-title">跳绳课堂群控</h2>
            <RopeSessionCreate
              onCreated={(sessionId) =>
                setOpenRope({ sessionId, classKind: "admin", classId: "" })
              }
            />
            <TeacherRopeSessionList
              onOpenRope={(sessionId, classId) =>
                setOpenRope({ sessionId, classKind: "admin", classId })
              }
            />
          </section>
          <section aria-label="连麦 PK">
            <h2 className="teacher-classes-section-title">连麦 PK</h2>
            <p className="teacher-classes-hint">
              跨班/跨校连麦：发起建房或凭 6 位邀请码应战，双方就绪后房主发令。
            </p>
            <CellGroup>
              <Cell
                title="连麦 PK 控场"
                value="进入"
                description="建房/凭邀请码加入、就绪、远程发令与急停、赛后战报"
                onPress={() => setOpenPk({ active: true })}
              />
            </CellGroup>
          </section>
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
    return <p>正在加载跳绳场次…</p>;
  }
  if (sessions.isError) {
    return <p>跳绳场次加载失败。</p>;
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
    return <p>正在加载学年学期…</p>;
  }
  if (!academicYearId || !semesterId || !classId) {
    return (
      <p>学校尚未设置当前学年学期，或尚未选定班级，暂时无法进入群控台。</p>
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

/** 班级页内跳绳入口：列出本人范围内场次，点进群控台；新建场次在班级页顶部完成。 */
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
      <h2 className="teacher-classes-section-title">跳绳课堂群控</h2>
      {sessions.isPending ? (
        <p>正在加载跳绳场次…</p>
      ) : sessions.isError ? (
        <p>跳绳场次加载失败。</p>
      ) : items.length === 0 ? (
        <p>这个班还没有跳绳场次，回班级列表新建一场。</p>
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
  if (sessions.isPending) return <p>正在加载跳绳场次…</p>;
  if (sessions.isError) return <p>跳绳场次加载失败。</p>;
  if (items.length === 0) {
    return (
      <p className="teacher-classes-hint">还没有跳绳场次，上方新建第一场。</p>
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
        <h2 className="teacher-classes-section-title">成绩录入</h2>
        <p>正在加载学年学期…</p>
      </section>
    );
  }
  if (!academicYearId || !semesterId) {
    return (
      <section aria-label="班级成绩录入">
        <h2 className="teacher-classes-section-title">成绩录入</h2>
        <p>学校尚未设置当前学年学期，暂时无法录入成绩。</p>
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
