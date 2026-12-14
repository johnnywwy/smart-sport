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
import { RopeConsole } from "./components/rope-console/RopeConsole";
import { RopePkConsole } from "./components/rope-pk/RopePkConsole";
import { RopeSessionCreate } from "./components/rope-session-create/RopeSessionCreate";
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
 * 教师「课堂」独立 Tab（对齐设计稿方案 B Tab 1）：
 * 上操场/上课时才关心的课堂群控、拍照点名、大屏遥控、连麦 PK 与跳绳场次。
 */
export function TeacherClassroomPage() {
  const identity = useSession((s) => s.currentIdentity);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const schoolId = identity?.orgId ?? "";
  const sessions = useTeacherRopeSessions();
  const calendar = useCurrentCalendar();

  const [openSession, setOpenSession] = useState<{
    sessionId: string;
    classId: string;
  } | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const pkOpen = searchParams.get("mode") === "pk";

  if (pkOpen) {
    return (
      <MobileShell title="跳绳连麦 PK" identityType={identity?.type}>
        <main className="teacher-classroom-page">
          <RopePkConsole
            schoolId={schoolId}
            sessions={sessions.data?.items ?? []}
            onBack={() => setSearchParams({}, { replace: true })}
          />
        </main>
      </MobileShell>
    );
  }

  if (openSession) {
    const academicYearId = calendar.data?.academicYear?.id;
    const semesterId = calendar.data?.semester?.id;
    return (
      <MobileShell title="课堂群控台" identityType={identity?.type}>
        <main className="teacher-classroom-page">
          {academicYearId && semesterId && openSession.classId ? (
            <RopeConsole
              schoolId={schoolId}
              sessionId={openSession.sessionId}
              classKind="admin"
              classId={openSession.classId}
              calendar={{ academicYearId, semesterId }}
              onBack={() => setOpenSession(null)}
            />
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

  const items = sessions.data?.items ?? [];

  return (
    <MobileShell title="课堂" identityType={identity?.type}>
      <PullRefresh
        onRefresh={async () => {
          await queryClient.invalidateQueries({ queryKey: ["mobile"] });
        }}
      >
        <main className="teacher-classroom-page">
          <section className="teacher-classroom-hero" aria-label="课堂控制台">
            <div>
              <p className="teacher-classroom-hero-sub">智能跳绳 · 现场授课</p>
              <h2>课堂群控与考勤</h2>
            </div>
            <div className="teacher-classroom-hero-actions">
              <Button
                variant="ghost"
                className="teacher-classroom-hero-btn teacher-classroom-hero-btn--primary"
                onPress={() => setShowCreate((v) => !v)}
              >
                {showCreate ? "收起建场表单" : "▶ 新建课堂场次"}
              </Button>
              <Button
                variant="ghost"
                className="teacher-classroom-hero-btn teacher-classroom-hero-btn--ghost"
                onPress={() => {
                  const first = items[0];
                  if (first) {
                    setOpenSession({
                      sessionId: first.id,
                      classId: first.classIds[0] ?? "",
                    });
                  } else {
                    setShowCreate(true);
                  }
                }}
              >
                📷 拍照点名考勤
              </Button>
            </div>
          </section>

          {showCreate ? (
            <div className="teacher-classroom-card">
              <RopeSessionCreate
                onCreated={(sessionId) => {
                  setShowCreate(false);
                  setOpenSession({ sessionId, classId: "" });
                }}
              />
            </div>
          ) : null}

          <section className="teacher-classroom-grid" aria-label="课堂工具">
            <Button
              variant="ghost"
              className="teacher-classroom-tile"
              onPress={() => {
                const first = items[0];
                if (first) {
                  setOpenSession({
                    sessionId: first.id,
                    classId: first.classIds[0] ?? "",
                  });
                } else {
                  setShowCreate(true);
                }
              }}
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
              <span>扫码绑定教室一体机、切视图</span>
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
              <strong>跳绳连麦 PK</strong>
              <span>6 位码发起跨班/跨校 PK</span>
            </Button>

            <Button
              variant="ghost"
              className="teacher-classroom-tile"
              onPress={() => void navigate("/classes")}
            >
              <span
                className="teacher-classroom-tile-icon teacher-classroom-tile-icon--amber"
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
                    d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
                  />
                </svg>
              </span>
              <strong>现场录成绩</strong>
              <span>进班级按国家标准自动算分</span>
            </Button>

            <Button
              variant="ghost"
              className="teacher-classroom-tile"
              onPress={() => void navigate("/classes")}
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
              <strong>协助绑跳绳</strong>
              <span>给本班学生现场绑定/解绑自购绳</span>
            </Button>
          </section>

          <section aria-label="近期跳绳场次">
            <h3 className="teacher-classroom-section-title">跳绳场次</h3>
            {items.length === 0 ? (
              <p className="teacher-classroom-hint">
                还没有跳绳场次，点上方「▶ 新建课堂场次」开始。
              </p>
            ) : (
              <CellGroup>
                {items.map((s) => (
                  <Cell
                    key={s.id}
                    title={s.title}
                    value={`${s.recordCount} 条成绩`}
                    description={`${STATUS_LABELS[s.status] ?? s.status} · 到课 ${s.presentCount} 人`}
                    onPress={() =>
                      setOpenSession({
                        sessionId: s.id,
                        classId: s.classIds[0] ?? "",
                      })
                    }
                  />
                ))}
              </CellGroup>
            )}
          </section>
        </main>
      </PullRefresh>
    </MobileShell>
  );
}
