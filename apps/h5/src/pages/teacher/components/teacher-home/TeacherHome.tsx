import { Button } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { useMobileTodos } from "../../../../shared/hooks/mobile/use-mobile-extras";
import { useTeacherClasses } from "../../../../shared/hooks/mobile/use-teacher-classes";
import { useMySportTasks } from "../../../../shared/hooks/mobile/use-teacher-sports";
import { formatShanghaiDateTime } from "../../../student/components/today-tasks/TodayTasks";
import "./TeacherHome.css";

type Shortcut = {
  id: string;
  label: string;
  colorClass: string;
  badge?: number;
  badgeTone?: "rose" | "amber";
  icon: ReactNode;
  action: () => void;
};

function formatSubjectLabel(subject: string | null | undefined) {
  if (!subject) return "体育";
  const lower = subject.trim().toLowerCase();
  if (lower === "pe" || lower === "homeroom" || lower === "sports") {
    return "体育";
  }
  return subject;
}

function todayGreeting() {
  const now = new Date();
  const h = now.getHours();
  const period = h < 12 ? "上午好" : h < 18 ? "下午好" : "晚上好";
  const weeks = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return `${period} · ${now.getMonth() + 1}月${now.getDate()}日 ${weeks[now.getDay()] ?? ""}`;
}

/**
 * 教师移动端首页（1:1 还原设计稿方案 B）：
 * 1. 纯翡翠绿渐变「今日教学概览」Hero 卡（今日作业完成 / 待审批申请 / 今日排课）；
 * 2. 2×4 彩色图标金刚区（课堂群控、拍照考勤、大屏遥控、跳绳 PK、成绩录入、布置作业、待办审批、学情预警）；
 * 3. 「待处理事项」白色圆角卡（待审批申请 + 未交运动作业）；
 * 4. 「我任教的班级」白色圆角卡（带琥珀色行政班/教学班标签 + 去上课按钮）。
 */
export function TeacherHome({ identity }: { identity: IdentitySummary }) {
  const navigate = useNavigate();
  const adminClasses = useTeacherClasses("admin");
  const teachingClasses = useTeacherClasses("teaching");
  const tasksQuery = useMySportTasks();
  const todosQuery = useMobileTodos();

  const adminItems = adminClasses.query.data?.items ?? [];
  const teachingItems = teachingClasses.query.data?.items ?? [];
  const allClasses = Array.from(
    new Map(
      [...adminItems, ...teachingItems].map((c) => [c.classId, c] as const),
    ).values(),
  );
  const totalClasses = allClasses.length;

  const taskItems = tasksQuery.data?.items ?? [];
  const totals = taskItems.reduce(
    (acc, item) => {
      for (const d of item.deliveries) {
        acc.expected += d.expectedCount;
        acc.completed += d.completedCount;
      }
      return acc;
    },
    { expected: 0, completed: 0 },
  );
  const hwRate =
    totals.expected > 0
      ? Math.round((totals.completed / totals.expected) * 100)
      : 0;

  const pendingTodoCnt = todosQuery.data?.pendingCount ?? 0;
  const incompleteTasks = taskItems
    .map((item) => {
      const expected = item.deliveries.reduce((s, d) => s + d.expectedCount, 0);
      const completed = item.deliveries.reduce(
        (s, d) => s + d.completedCount,
        0,
      );
      return { item, missing: Math.max(0, expected - completed), expected };
    })
    .filter((x) => x.missing > 0);
  const alertCount = incompleteTasks.length;

  const shortcuts: Shortcut[] = [
    {
      id: "control",
      label: "课堂群控",
      colorClass: "teacher-home-icon--emerald",
      action: () => void navigate("/classroom"),
      icon: (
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
            d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z"
          />
        </svg>
      ),
    },
    {
      id: "attendance",
      label: "随堂考勤",
      colorClass: "teacher-home-icon--cyan",
      action: () => void navigate("/classroom?sub=attendance"),
      icon: (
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
            d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z"
          />
        </svg>
      ),
    },
    {
      id: "screen",
      label: "大屏遥控",
      colorClass: "teacher-home-icon--violet",
      action: () => void navigate("/classroom?sub=screen"),
      icon: (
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
      ),
    },
    {
      id: "pk",
      label: "发起比赛",
      colorClass: "teacher-home-icon--rose",
      action: () => void navigate("/classroom?mode=pk"),
      icon: (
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
      ),
    },
    {
      id: "devices",
      label: "公用跳绳",
      colorClass: "teacher-home-icon--amber",
      action: () => void navigate("/classroom?sub=devices"),
      icon: (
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
      ),
    },
    {
      id: "homework",
      label: "发布作业",
      colorClass: "teacher-home-icon--indigo",
      action: () => void navigate("/classes?tab=homework&publish=1"),
      icon: (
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
            d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z"
          />
        </svg>
      ),
    },
    {
      id: "todo",
      label: "待办审批",
      colorClass: "teacher-home-icon--blue",
      badge: pendingTodoCnt,
      badgeTone: "rose",
      action: () => void navigate("/todos"),
      icon: (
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
            d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      ),
    },
    {
      id: "alert",
      label: "学情预警",
      colorClass: "teacher-home-icon--orange",
      badge: alertCount,
      badgeTone: "amber",
      action: () => void navigate("/alerts"),
      icon: (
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
            d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
          />
        </svg>
      ),
    },
  ];

  const pendingCardsCount =
    (pendingTodoCnt > 0 ? 1 : 0) + Math.min(2, incompleteTasks.length);

  return (
    <div className="teacher-home">
      <section className="teacher-home-hero" aria-label="今日教学概览">
        <div className="teacher-home-hero-top">
          <div>
            <p className="teacher-home-hero-sub">
              {todayGreeting()} · {identity.departmentName || identity.typeName}
            </p>
            <h2>今日教学概览</h2>
          </div>
          <span className="teacher-home-hero-pill">
            任教 {totalClasses} 个班
          </span>
        </div>
        <div className="teacher-home-stats">
          <Button
            variant="ghost"
            className="teacher-home-stat"
            onPress={() => void navigate("/classes?tab=homework")}
          >
            <strong>{hwRate}%</strong>
            <span>今日作业完成</span>
          </Button>
          <Button
            variant="ghost"
            className="teacher-home-stat"
            onPress={() => void navigate("/todos")}
          >
            <strong>{pendingTodoCnt}</strong>
            <span>待审批申请</span>
          </Button>
          <Button
            variant="ghost"
            className="teacher-home-stat"
            onPress={() => void navigate("/classroom")}
          >
            <strong>{totalClasses}</strong>
            <span>今日排课</span>
          </Button>
        </div>
      </section>

      <section className="teacher-home-grid-card" aria-label="快捷功能">
        <div className="teacher-home-grid">
          {shortcuts.map((item) => (
            <Button
              key={item.id}
              variant="ghost"
              className="teacher-home-shortcut"
              onPress={item.action}
            >
              <span
                className={`teacher-home-shortcut-icon ${item.colorClass}`}
                aria-hidden="true"
              >
                {item.icon}
              </span>
              {item.badge !== undefined && item.badge > 0 ? (
                <span
                  className={
                    item.badgeTone === "amber"
                      ? "teacher-home-badge teacher-home-badge--amber"
                      : "teacher-home-badge teacher-home-badge--rose"
                  }
                >
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              ) : null}
              <span>{item.label}</span>
            </Button>
          ))}
        </div>
      </section>

      <section className="teacher-home-card" aria-label="待处理事项">
        <div className="teacher-home-card-head">
          <h3>待处理事项</h3>
          <span className="teacher-home-card-count">
            {pendingCardsCount} 项
          </span>
        </div>
        {pendingCardsCount === 0 ? (
          <p className="teacher-home-empty">
            当前暂无待审批申请或未交运动作业。
          </p>
        ) : (
          <div className="teacher-home-todo-list">
            {pendingTodoCnt > 0 ? (
              <Button
                variant="ghost"
                className="teacher-home-todo-row"
                onPress={() => void navigate("/todos")}
              >
                <div className="teacher-home-todo-main">
                  <strong>{pendingTodoCnt} 条待办审批待处理</strong>
                  <span>点击进入待办审批中心逐条处理</span>
                </div>
                <span className="teacher-home-chevron" aria-hidden="true">
                  ›
                </span>
              </Button>
            ) : null}
            {incompleteTasks.slice(0, 2).map(({ item, missing }) => (
              <Button
                key={item.id}
                variant="ghost"
                className="teacher-home-todo-row"
                onPress={() =>
                  void navigate(
                    `/classes?tab=homework&taskId=${encodeURIComponent(item.id)}`,
                  )
                }
              >
                <div className="teacher-home-todo-main">
                  <strong>
                    {item.label || item.sportItemName} · {missing} 人未交
                  </strong>
                  <span>
                    截止 {formatShanghaiDateTime(item.deadline)} · 点击查看明细
                  </span>
                </div>
                <span className="teacher-home-chevron" aria-hidden="true">
                  ›
                </span>
              </Button>
            ))}
          </div>
        )}
      </section>

      <section className="teacher-home-card" aria-label="我任教的班级">
        <div className="teacher-home-card-head">
          <h3>我任教的班级</h3>
          <Button
            variant="ghost"
            className="teacher-home-link"
            onPress={() => void navigate("/classes")}
          >
            全部班级 ›
          </Button>
        </div>
        {allClasses.length === 0 ? (
          <p className="teacher-home-empty">
            本学期暂未分配任教班级，请联系学校管理员在后台配置任课安排。
          </p>
        ) : (
          <div className="teacher-home-class-list">
            {allClasses.slice(0, 4).map((c) => {
              const classDeliveries = taskItems.flatMap((t) =>
                t.deliveries.filter((d) => d.classId === c.classId),
              );
              const classExpected = classDeliveries.reduce(
                (s, d) => s + d.expectedCount,
                0,
              );
              const classCompleted = classDeliveries.reduce(
                (s, d) => s + d.completedCount,
                0,
              );
              const metaText =
                classExpected > 0
                  ? `${classDeliveries[0]?.expectedCount ?? classExpected}人 · 本周作业 ${Math.round((classCompleted / classExpected) * 100)}%`
                  : [
                      formatSubjectLabel(c.subject),
                      c.isHead ? "班主任" : "任课教师",
                    ]
                      .filter(Boolean)
                      .join(" · ");
              return (
                <div key={c.id} className="teacher-home-class-row">
                  <Button
                    variant="ghost"
                    className="teacher-home-class-info"
                    onPress={() =>
                      void navigate(
                        `/classes?classId=${encodeURIComponent(c.classId)}&kind=${c.classKind}&name=${encodeURIComponent(c.className)}`,
                      )
                    }
                  >
                    <div className="teacher-home-class-title">
                      <strong>{c.className}</strong>
                      <span className="teacher-home-class-tag">
                        {c.classKind === "admin" ? "行政班" : "教学班"}
                      </span>
                    </div>
                    <span className="teacher-home-class-meta">{metaText}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    className="teacher-home-go-class"
                    onPress={() =>
                      void navigate(
                        `/classroom?classId=${encodeURIComponent(c.classId)}`,
                      )
                    }
                  >
                    去上课
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
