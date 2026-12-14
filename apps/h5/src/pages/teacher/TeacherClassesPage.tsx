import { Button } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Cell, CellGroup } from "../../shared/components/cell/Cell";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import { useCurrentCalendar } from "../../shared/hooks/mobile/use-current-calendar";
import { useTeacherRopeSessions } from "../../shared/hooks/mobile/use-teacher-rope";
import { useSession } from "../../shared/stores/session";
import { ClassScoreEntry } from "./components/class-score-entry/ClassScoreEntry";
import { ClassStudents } from "./components/class-students/ClassStudents";
import { RopeConsole } from "./components/rope-console/RopeConsole";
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

type SubTab = "classes" | "homework";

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
 * 教师「班级」Tab（对齐设计稿方案 B Tab 2）：
 * 顶部两段胶囊切换：我的班级 | 作业管理；点进班级查看学生名单、协助绑绳、成绩录入与本班场次。
 */
export function TeacherClassesPage() {
  const identity = useSession((s) => s.currentIdentity);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const subTab: SubTab =
    searchParams.get("tab") === "homework" ? "homework" : "classes";

  const [openClass, setOpenClass] = useState<OpenClass | null>(null);
  const [openRope, setOpenRope] = useState<OpenRopeSession | null>(null);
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
    <MobileShell title="班级" identityType={identity?.type}>
      <PullRefresh
        onRefresh={async () => {
          await queryClient.invalidateQueries({ queryKey: ["mobile"] });
        }}
      >
        <main className="teacher-classes-page">
          <div
            className="teacher-classes-seg"
            role="tablist"
            aria-label="班级与作业切换"
          >
            <Button
              variant="ghost"
              className={
                subTab === "classes"
                  ? "teacher-classes-seg-btn teacher-classes-seg-btn--active"
                  : "teacher-classes-seg-btn"
              }
              onPress={() => setSubTab("classes")}
            >
              我的班级
            </Button>
            <Button
              variant="ghost"
              className={
                subTab === "homework"
                  ? "teacher-classes-seg-btn teacher-classes-seg-btn--active"
                  : "teacher-classes-seg-btn"
              }
              onPress={() => setSubTab("homework")}
            >
              作业管理
            </Button>
          </div>

          {subTab === "classes" ? (
            <TeacherClasses
              onOpenClass={(kind, classId, className) =>
                setOpenClass({ kind, classId, className })
              }
              onAssignHomework={() => setSubTab("homework")}
              onGoClassroom={() => void navigate("/classroom")}
            />
          ) : (
            <>
              <div className="teacher-classes-card">
                <div className="teacher-classes-section-head">
                  <h2 className="teacher-classes-section-title">
                    新建体育作业
                  </h2>
                </div>
                <SportTaskForm onCreated={() => {}} />
              </div>
              <section aria-label="我布置过的作业">
                <div className="teacher-classes-section-head">
                  <h2 className="teacher-classes-section-title">
                    我布置过的作业
                  </h2>
                </div>
                <SportTasks />
              </section>
            </>
          )}
        </main>
      </PullRefresh>
    </MobileShell>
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
        <h2 className="teacher-classes-section-title">本班跳绳场次</h2>
      </div>
      {sessions.isPending ? (
        <p className="teacher-classes-hint">正在加载跳绳场次…</p>
      ) : sessions.isError ? (
        <p className="teacher-classes-hint">跳绳场次加载失败。</p>
      ) : items.length === 0 ? (
        <p className="teacher-classes-hint">
          这个班还没有跳绳场次，去底部「课堂」页新建一场。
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
