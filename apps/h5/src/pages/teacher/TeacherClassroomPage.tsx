import { Button, Input } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { Cell, CellGroup } from "../../shared/components/cell/Cell";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import { useCurrentCalendar } from "../../shared/hooks/mobile/use-current-calendar";
import { useSchoolPoolRopes } from "../../shared/hooks/mobile/use-mobile-extras";
import {
  useClaimPersonalRope,
  usePersonalRopes,
  useUnbindPersonalRope,
} from "../../shared/hooks/mobile/use-personal-rope";
import {
  useClassStudents,
  useTeacherClasses,
} from "../../shared/hooks/mobile/use-teacher-classes";
import { useTeacherRopeSessions } from "../../shared/hooks/mobile/use-teacher-rope";
import { useSession } from "../../shared/stores/session";
import { RopeAttendance } from "./components/rope-attendance/RopeAttendance";
import { RopeGroupControl } from "./components/rope-console/RopeGroupControl";
import { RopePkConsole } from "./components/rope-pk/RopePkConsole";
import { RopeSessionCreate } from "./components/rope-session-create/RopeSessionCreate";
import { SchoolRopesMonitor } from "./components/school-ropes-monitor/SchoolRopesMonitor";
import { ScreenRemote } from "./components/screen-remote/ScreenRemote";
import "./TeacherClassroomPage.css";

const STATUS_LABELS: Record<string, string> = {
  draft: "待开赛",
  ready: "准备就绪",
  running: "进行中",
  paused: "已暂停",
  finished: "已结束",
  locked: "已锁定",
};

/**
 * 教师「课堂」独立 Tab（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 纯翡翠绿当前上课班级 Hero + 公用绳告警横幅 + 2×2 课堂工具（大屏遥控/发起比赛 PK/新建场次/公用跳绳）+ 近期跳绳场次。
 */
export function TeacherClassroomPage() {
  const identity = useSession((s) => s.currentIdentity);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const schoolId = identity?.orgId ?? "";
  const sessions = useTeacherRopeSessions();
  const calendar = useCurrentCalendar();
  const poolRopes = useSchoolPoolRopes();
  const adminClasses = useTeacherClasses("admin");
  const teachingClasses = useTeacherClasses("teaching");

  const allClasses = Array.from(
    new Map(
      [
        ...(adminClasses.query.data?.items ?? []),
        ...(teachingClasses.query.data?.items ?? []),
      ].map((c) => [c.classId, c] as const),
    ).values(),
  );

  const [selectedClassId, setSelectedClassId] = useState<string>(
    () => searchParams.get("classId") ?? "",
  );
  const activeClass =
    allClasses.find((c) => c.classId === selectedClassId) ?? allClasses[0];

  const [openSession, setOpenSession] = useState<{
    sessionId: string;
    classId: string;
  } | null>(null);
  const [showCreate, setShowCreate] = useState(
    () => searchParams.get("create") === "1",
  );
  const [groupView, setGroupView] = useState<"control" | "attendance">(
    "control",
  );
  const screenParams = searchParams.get("sub") === "screen";
  const [studentProfileId, setStudentProfileId] = useState<string | null>(null);

  const pkOpen = searchParams.get("mode") === "pk";
  const devicesOpen = searchParams.get("sub") === "devices";
  const attendanceParam = searchParams.get("sub") === "attendance";
  const items = sessions.data?.items ?? [];

  useEffect(() => {
    if (!attendanceParam || openSession || showCreate) return;
    if (items.length === 0) return;
    const first =
      items.find(
        (s) => activeClass && s.classIds.includes(activeClass.classId),
      ) ?? items[0];
    if (first) {
      setGroupView("attendance");
      setOpenSession({
        sessionId: first.id,
        classId: first.classIds[0] ?? activeClass?.classId ?? "",
      });
      setSearchParams({}, { replace: true });
    }
  }, [
    attendanceParam,
    openSession,
    showCreate,
    items,
    activeClass,
    setSearchParams,
  ]);

  if (pkOpen) {
    return (
      <MobileShell
        title="发起比赛 / 连麦 PK"
        identityType={identity?.type}
        onBack={() => setSearchParams({}, { replace: true })}
      >
        <main className="teacher-classroom-page">
          <RopePkConsole
            schoolId={schoolId}
            sessions={sessions.data?.items ?? []}
            onBack={() => setSearchParams({}, { replace: true })}
            onCreateSession={() => {
              setSearchParams({}, { replace: true });
              setShowCreate(true);
            }}
            onOpenScreen={() =>
              setSearchParams({ sub: "screen" }, { replace: true })
            }
          />
        </main>
      </MobileShell>
    );
  }

  if (devicesOpen) {
    return (
      <MobileShell
        title="公用跳绳管理"
        identityType={identity?.type}
        onBack={() => setSearchParams({}, { replace: true })}
      >
        <main className="teacher-classroom-page">
          <SchoolRopesMonitor
            sessionId={items[0]?.id}
            classKind={activeClass?.classKind}
            classId={activeClass?.classId}
            onGoCreate={() => {
              setSearchParams({}, { replace: true });
              setShowCreate(true);
            }}
          />
        </main>
      </MobileShell>
    );
  }

  if (screenParams) {
    return (
      <MobileShell
        title="大屏遥控器"
        identityType={identity?.type}
        onBack={() => setSearchParams({}, { replace: true })}
      >
        <main className="teacher-classroom-page">
          <ScreenRemote
            sessions={(sessions.data?.items ?? []).map((s) => ({
              id: s.id,
              title: s.title,
              status: s.status,
            }))}
            onGoCreate={() => {
              setSearchParams({}, { replace: true });
              setShowCreate(true);
            }}
          />
        </main>
      </MobileShell>
    );
  }

  if (showCreate) {
    return (
      <MobileShell
        title="新建跳绳场次"
        identityType={identity?.type}
        onBack={() => setShowCreate(false)}
      >
        <main className="teacher-classroom-page">
          <div className="teacher-classroom-card">
            <RopeSessionCreate
              onCreated={(sessionId) => {
                setShowCreate(false);
                setOpenSession({
                  sessionId,
                  classId: activeClass?.classId ?? "",
                });
              }}
            />
          </div>
        </main>
      </MobileShell>
    );
  }

  if (openSession) {
    const academicYearId = calendar.data?.academicYear?.id;
    const semesterId = calendar.data?.semester?.id;
    if (studentProfileId) {
      return (
        <MobileShell
          title="学生跳绳档案"
          identityType={identity?.type}
          onBack={() => setStudentProfileId(null)}
        >
          <main className="teacher-classroom-page">
            <ClassStudentProfile
              classKind={activeClass?.classKind ?? "admin"}
              classId={openSession.classId}
              studentId={studentProfileId}
              className={activeClass?.className ?? ""}
              calendar={
                academicYearId && semesterId
                  ? { academicYearId, semesterId }
                  : null
              }
              onBack={() => setStudentProfileId(null)}
            />
          </main>
        </MobileShell>
      );
    }
    return (
      <MobileShell
        title={groupView === "attendance" ? "随堂考勤" : "课堂群控台"}
        identityType={identity?.type}
        onBack={() => {
          setOpenSession(null);
          setGroupView("control");
        }}
      >
        <main className="teacher-classroom-page">
          {academicYearId && semesterId && openSession.classId ? (
            groupView === "attendance" ? (
              <RopeAttendance
                sessionId={openSession.sessionId}
                classKind={activeClass?.classKind ?? "admin"}
                classId={openSession.classId}
                className={activeClass?.className ?? "当前班级"}
                calendar={{ academicYearId, semesterId }}
                onSaved={() => setGroupView("control")}
                onBackToClassroom={() => setGroupView("control")}
              />
            ) : (
              <RopeGroupControl
                schoolId={schoolId}
                sessionId={openSession.sessionId}
                classKind={activeClass?.classKind ?? "admin"}
                classId={openSession.classId}
                className={activeClass?.className ?? ""}
                calendar={{ academicYearId, semesterId }}
                onBack={() => setOpenSession(null)}
                onOpenScreen={() =>
                  setSearchParams({ sub: "screen" }, { replace: true })
                }
                onOpenDevices={() =>
                  setSearchParams({ sub: "devices" }, { replace: true })
                }
                onOpenStudentProfile={(studentId) =>
                  setStudentProfileId(studentId)
                }
                onOpenAttendance={() => setGroupView("attendance")}
              />
            )
          ) : (
            <div className="teacher-classroom-card">
              <p className="teacher-classroom-hint">
                当前场次缺少班级或学年学期信息，请返回重新选择。
              </p>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => setOpenSession(null)}
              >
                返回课堂
              </Button>
            </div>
          )}
        </main>
      </MobileShell>
    );
  }

  const ropes = poolRopes.data?.items ?? [];
  const issueRopes = ropes.filter(
    (d) =>
      d.status === "offline" ||
      d.status === "maintenance" ||
      d.status === "low_battery" ||
      (d.battery != null && d.battery < 20),
  );
  const onlineRopes = ropes.filter(
    (d) => d.status !== "offline" && d.status !== "maintenance",
  );

  const openSessionFor = (view: "control" | "attendance") => {
    const first =
      items.find(
        (s) =>
          s.sessionType !== "competition" &&
          s.pkRoomId == null &&
          activeClass &&
          s.classIds.includes(activeClass.classId),
      ) ??
      items.find(
        (s) => s.sessionType !== "competition" && s.pkRoomId == null,
      ) ??
      items.find(
        (s) => activeClass && s.classIds.includes(activeClass.classId),
      ) ??
      items[0];
    if (first) {
      setGroupView(view);
      setOpenSession({
        sessionId: first.id,
        classId: first.classIds[0] ?? activeClass?.classId ?? "",
      });
    } else {
      setShowCreate(true);
    }
  };

  const cycleClass = () => {
    if (allClasses.length <= 1) return;
    const idx = allClasses.findIndex((c) => c.classId === activeClass?.classId);
    const next = allClasses[(idx + 1) % allClasses.length];
    if (next) setSelectedClassId(next.classId);
  };

  return (
    <MobileShell title="课堂" identityType={identity?.type}>
      <PullRefresh
        onRefresh={async () => {
          await queryClient.invalidateQueries({ queryKey: ["mobile"] });
        }}
      >
        <main className="teacher-classroom-page">
          <section className="teacher-classroom-hero" aria-label="当前上课班级">
            <div className="teacher-classroom-hero-top">
              <div>
                <p className="teacher-classroom-hero-sub">当前上课班级</p>
                <h2>{activeClass?.className ?? "智能跳绳课堂"}</h2>
              </div>
              {allClasses.length > 0 ? (
                <Button
                  variant="ghost"
                  className="teacher-classroom-class-pill"
                  onPress={cycleClass}
                >
                  {activeClass?.className ?? "切换班级"}
                  {allClasses.length > 1 ? " ▾" : ""}
                </Button>
              ) : null}
            </div>
            <div className="teacher-classroom-hero-actions">
              <Button
                variant="ghost"
                className="teacher-classroom-hero-btn teacher-classroom-hero-btn--primary"
                onPress={() => openSessionFor("control")}
              >
                ▶ 进入课堂群控
              </Button>
              <Button
                variant="ghost"
                className="teacher-classroom-hero-btn teacher-classroom-hero-btn--ghost"
                onPress={() => openSessionFor("attendance")}
              >
                随堂点名考勤
              </Button>
            </div>
          </section>

          {issueRopes.length > 0 ? (
            <Button
              variant="ghost"
              className="teacher-classroom-alert"
              onPress={() =>
                setSearchParams({ sub: "devices" }, { replace: true })
              }
            >
              <span className="teacher-classroom-alert-text">
                本校跳绳 {onlineRopes.length}/{ropes.length} 根在线 ·{" "}
                {issueRopes.length} 根低电
              </span>
              <span className="teacher-classroom-alert-link">查看 ›</span>
            </Button>
          ) : null}

          <section className="teacher-classroom-grid" aria-label="课堂工具">
            <Button
              variant="ghost"
              className="teacher-classroom-tile"
              onPress={() =>
                setSearchParams({ sub: "screen" }, { replace: true })
              }
            >
              <span
                className="teacher-classroom-tile-icon teacher-classroom-tile-icon--violet"
                aria-hidden="true"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 20.25h12m-7.5-3v3m3-3v3m-10.125-3h17.25c.621 0 1.125-.504 1.125-1.125V4.875c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125z"
                  />
                </svg>
              </span>
              <strong>大屏遥控</strong>
              <span>输入 6 位码绑定大屏</span>
            </Button>

            <Button
              variant="ghost"
              className="teacher-classroom-tile"
              onPress={() => setSearchParams({ mode: "pk" }, { replace: true })}
            >
              <span
                className="teacher-classroom-tile-icon teacher-classroom-tile-icon--rose"
                aria-hidden="true"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 01-.982-3.172M9.497 14.25a7.454 7.454 0 00.981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 007.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M18.75 4.236c.982.143 1.954.317 2.916.52A6.003 6.003 0 0116.27 9.728M18.75 4.236V4.5c0 2.108-.966 3.99-2.48 5.228"
                  />
                </svg>
              </span>
              <strong>发起比赛 PK</strong>
              <span>6 位码跨班/跨校连麦 PK</span>
            </Button>

            <Button
              variant="ghost"
              className="teacher-classroom-tile"
              onPress={() => setShowCreate(true)}
            >
              <span
                className="teacher-classroom-tile-icon teacher-classroom-tile-icon--emerald"
                aria-hidden="true"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 4.5v15m7.5-7.5h-15"
                  />
                </svg>
              </span>
              <strong>新建场次</strong>
              <span>定时/耐力/自由跳快速开场</span>
            </Button>

            <Button
              variant="ghost"
              className="teacher-classroom-tile"
              onPress={() =>
                setSearchParams({ sub: "devices" }, { replace: true })
              }
            >
              <span
                className="teacher-classroom-tile-icon teacher-classroom-tile-icon--teal"
                aria-hidden="true"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085"
                  />
                </svg>
              </span>
              <strong>公用跳绳</strong>
              <span>临时代绑、换绳与电量监控</span>
            </Button>
          </section>

          <section className="teacher-classroom-card" aria-label="近期跳绳场次">
            <div className="teacher-classroom-card-head">
              <h3 className="teacher-classroom-section-title">近期跳绳场次</h3>
              <Button
                variant="ghost"
                className="teacher-classroom-create-link"
                onPress={() => setShowCreate(true)}
              >
                + 新建场次
              </Button>
            </div>
            {items.length === 0 ? (
              <p className="teacher-classroom-hint">
                还没有跳绳场次，点上方「新建场次」即可快速开场。
              </p>
            ) : (
              <CellGroup>
                {items.map((s) => {
                  const isPk =
                    s.pkRoomId != null || s.sessionType === "competition";
                  return (
                    <Cell
                      key={s.id}
                      title={s.title}
                      value={
                        <span className="teacher-classroom-create-link">
                          {isPk ? "进赛场" : "去群控"}
                        </span>
                      }
                      description={`${STATUS_LABELS[s.status] ?? s.status} · 到课 ${s.presentCount} 人`}
                      onPress={() => {
                        if (isPk) {
                          setSearchParams({ mode: "pk" }, { replace: true });
                        } else {
                          setOpenSession({
                            sessionId: s.id,
                            classId:
                              s.classIds[0] ?? activeClass?.classId ?? "",
                          });
                        }
                      }}
                    />
                  );
                })}
              </CellGroup>
            )}
          </section>
        </main>
      </PullRefresh>
    </MobileShell>
  );
}

function ClassStudentProfile({
  classKind,
  classId,
  studentId,
  className,
  calendar,
  onBack,
}: {
  classKind: "admin" | "teaching";
  classId: string;
  studentId: string;
  className: string;
  calendar: { academicYearId: string; semesterId: string } | null;
  onBack: () => void;
}) {
  const students = useClassStudents(classKind, classId, calendar);
  const personalRopes = usePersonalRopes();
  const claimMutation = useClaimPersonalRope();
  const unbindMutation = useUnbindPersonalRope();
  const recordsQuery = useTeacherRopeSessions();
  const [ropeCode, setRopeCode] = useState("");
  const [feedback, setFeedback] = useState("");
  const student = (students.data?.items ?? []).find((s) => s.id === studentId);
  const boundRope = (personalRopes.data?.items ?? []).find(
    (r) => r.ownerStudentId === studentId,
  );
  const sessionCount = recordsQuery.data?.items.length ?? 0;

  const assistBind = async () => {
    setFeedback("");
    const code = ropeCode.trim();
    if (code.length < 2) {
      setFeedback("请输入或扫描学生的跳绳编号");
      return;
    }
    try {
      await claimMutation.mutateAsync({ code, studentId });
      setRopeCode("");
      setFeedback(`已协助绑定 ${code}`);
    } catch (caught) {
      setFeedback(
        caught instanceof Error ? caught.message : "协助绑定失败，请重试。",
      );
    }
  };

  const unbind = async () => {
    if (!boundRope) return;
    setFeedback("");
    try {
      await unbindMutation.mutateAsync({
        deviceId: boundRope.id,
        version: boundRope.version,
      });
      setFeedback("已协助解绑自购跳绳");
    } catch (caught) {
      setFeedback(
        caught instanceof Error ? caught.message : "解绑失败，请重试。",
      );
    }
  };

  return (
    <section aria-label="学生跳绳档案" className="teacher-classroom-card">
      <div className="teacher-classroom-card-head">
        <div>
          <h3 className="teacher-classroom-section-title">
            {student?.name ?? "学生"} · {className}
          </h3>
          <p className="teacher-classroom-hint">
            仅展示跳绳记录与自购绳绑定 · 不展示敏感证件信息
          </p>
        </div>
        <span className="teacher-classroom-chip">{className}</span>
      </div>
      {student?.studentNo ? (
        <p className="teacher-classroom-hint">学号 {student.studentNo}</p>
      ) : null}

      <h4 className="teacher-classroom-subtitle">教师协助管理自购跳绳</h4>
      {boundRope ? (
        <div className="teacher-classroom-profile-row">
          <div>
            <strong>{boundRope.deviceSn}</strong>
            <p className="teacher-classroom-hint">
              已绑定个人专属绳
              {boundRope.battery != null ? ` · 电量 ${boundRope.battery}%` : ""}
            </p>
          </div>
          <Button
            variant="ghost"
            className="teacher-classroom-unbind-btn"
            isDisabled={unbindMutation.isPending}
            onPress={() => void unbind()}
          >
            解绑
          </Button>
        </div>
      ) : (
        <div className="teacher-classroom-bind-row">
          <Input
            aria-label="输入绳柄编号协助绑定"
            placeholder="输入绳柄编号协助绑定"
            value={ropeCode}
            onChange={(e) => setRopeCode(e.target.value)}
          />
          <Button
            variant="primary"
            isDisabled={claimMutation.isPending}
            onPress={() => void assistBind()}
          >
            协助绑定
          </Button>
        </div>
      )}
      {feedback ? (
        <p className="teacher-classroom-hint" role="status">
          {feedback}
        </p>
      ) : null}

      <h4 className="teacher-classroom-subtitle">最近跳绳表现</h4>
      <div className="teacher-classroom-profile-stats">
        <div>
          <span>课堂 1 分钟跳绳</span>
          <strong>{sessionCount > 0 ? "前往记录查看" : "暂无记录"}</strong>
        </div>
        <div>
          <span>本周跳绳打卡</span>
          <strong className="teacher-classroom-profile-green">
            以运动记录为准
          </strong>
        </div>
      </div>
      <Button variant="ghost" size="sm" onPress={onBack}>
        ‹ 返回群控台
      </Button>
      {students.isLoading || personalRopes.isLoading ? (
        <p className="teacher-classroom-hint" role="status">
          正在加载学生档案…
        </p>
      ) : null}
    </section>
  );
}
