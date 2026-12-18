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
import { ClassStudents } from "./components/class-students/ClassStudents";
import { RopeGroupControl } from "./components/rope-console/RopeGroupControl";
import { RopeHomeworkDetail } from "./components/rope-homework/RopeHomeworkDetail";
import { RopeHomeworkPublish } from "./components/rope-homework/RopeHomeworkPublish";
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
  className: string;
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

  const [openClass, setOpenClass] = useState<OpenClass | null>(() => {
    const classId = searchParams.get("classId");
    if (!classId) return null;
    const kind = searchParams.get("kind") === "teaching" ? "teaching" : "admin";
    const className = searchParams.get("name") || "学生名单";
    return { kind, classId, className };
  });
  const [openRope, setOpenRope] = useState<OpenRopeSession | null>(null);
  const [openHomeworkId, setOpenHomeworkId] = useState<string | null>(
    () => searchParams.get("taskId") || null,
  );
  const publishOpen = searchParams.get("publish") === "1";
  const schoolId = identity?.orgId ?? "";

  const setSubTab = (next: SubTab) => {
    setSearchParams(next === "classes" ? {} : { tab: next }, { replace: true });
  };

  if (openHomeworkId) {
    return (
      <MobileShell
        title="作业完成详情"
        identityType={identity?.type}
        onBack={() => {
          setOpenHomeworkId(null);
          if (searchParams.get("taskId")) {
            setSearchParams({ tab: "homework" }, { replace: true });
          }
        }}
      >
        <main className="teacher-classes-page">
          <RopeHomeworkDetail
            taskId={openHomeworkId}
            onBack={() => setOpenHomeworkId(null)}
          />
        </main>
      </MobileShell>
    );
  }

  if (publishOpen) {
    return (
      <MobileShell
        title="发布跳绳作业"
        identityType={identity?.type}
        onBack={() => setSearchParams({ tab: "homework" }, { replace: true })}
      >
        <main className="teacher-classes-page">
          <RopeHomeworkPublish
            onCreated={() =>
              setSearchParams({ tab: "homework" }, { replace: true })
            }
          />
        </main>
      </MobileShell>
    );
  }

  if (openRope) {
    return (
      <MobileShell
        title="跳绳课堂群控"
        identityType={identity?.type}
        onBack={() => setOpenRope(null)}
      >
        <main className="teacher-classes-page">
          <RopeConsoleSection
            schoolId={schoolId}
            sessionId={openRope.sessionId}
            classKind={openRope.classKind}
            classId={openRope.classId}
            className={openRope.className}
            onBack={() => setOpenRope(null)}
            onNavigateClassroom={(query) => void navigate(`/classroom${query}`)}
          />
        </main>
      </MobileShell>
    );
  }

  if (openClass) {
    return (
      <MobileShell
        title="学生名单"
        identityType={identity?.type}
        onBack={() => {
          setOpenClass(null);
          if (searchParams.get("classId")) {
            setSearchParams({}, { replace: true });
          }
        }}
      >
        <main className="teacher-classes-page">
          <ClassStudents
            kind={openClass.kind}
            classId={openClass.classId}
            className={openClass.className}
            onCreateSession={() => void navigate("/classroom?create=1")}
          />
          <TeacherRopeOpenSection
            kind={openClass.kind}
            classId={openClass.classId}
            onOpenRope={(sessionId) =>
              setOpenRope({
                sessionId,
                classKind: openClass.kind,
                classId: openClass.classId,
                className: openClass.className,
              })
            }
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
              onAssignHomework={() =>
                setSearchParams(
                  { tab: "homework", publish: "1" },
                  { replace: true },
                )
              }
              onViewAlerts={() => void navigate("/alerts")}
            />
          ) : (
            <>
              <Button
                variant="ghost"
                className="teacher-classes-publish-entry"
                onPress={() =>
                  setSearchParams(
                    { tab: "homework", publish: "1" },
                    { replace: true },
                  )
                }
              >
                <span className="teacher-classes-publish-text">
                  <strong>+ 发布新跳绳作业</strong>
                  <span>多班下发目标次数与截止时间</span>
                </span>
                <span className="teacher-classes-publish-link">去发布 →</span>
              </Button>
              <SportTasks onOpenTask={(taskId) => setOpenHomeworkId(taskId)} />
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
  className,
  onBack,
  onNavigateClassroom,
}: {
  schoolId: string;
  sessionId: string;
  classKind: "admin" | "teaching";
  classId: string;
  className: string;
  onBack: () => void;
  onNavigateClassroom: (query: string) => void;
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
    <RopeGroupControl
      schoolId={schoolId}
      sessionId={sessionId}
      classKind={classKind}
      classId={classId}
      className={className}
      calendar={{ academicYearId, semesterId }}
      onBack={onBack}
      onOpenScreen={() => onNavigateClassroom("?sub=screen")}
      onOpenDevices={() => onNavigateClassroom("?sub=devices")}
      onOpenAttendance={() => onNavigateClassroom("?sub=attendance")}
      onOpenStudentProfile={onBack}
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
