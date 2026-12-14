import { Button } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import type { ReactNode } from "react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useTeacherClasses } from "../../../../shared/hooks/mobile/use-teacher-classes";
import { useTeacherRopeSessions } from "../../../../shared/hooks/mobile/use-teacher-rope";
import { useMySportTasks } from "../../../../shared/hooks/mobile/use-teacher-sports";
import { SportTaskForm } from "../sport-task-form/SportTaskForm";
import { SportTasks } from "../sport-tasks/SportTasks";
import "./TeacherHome.css";

type Shortcut = {
  id: string;
  label: string;
  colorClass: string;
  icon: ReactNode;
  action: () => void;
};

/**
 * 教师移动端首页（对齐确认版 Bento 设计稿）：
 * 1. 顶部活力渐变教学概览卡（今日作业 / 跳绳场次 / 今日排课，不塞设备在线数）；
 * 2. 2×4 彩色圆角图标快捷功能金刚区；
 * 3. 我布置的运动任务（含按需展开的布置新任务表单）。
 */
export function TeacherHome({ identity }: { identity: IdentitySummary }) {
  const navigate = useNavigate();
  const [showTaskForm, setShowTaskForm] = useState(false);
  const adminClasses = useTeacherClasses("admin");
  const teachingClasses = useTeacherClasses("teaching");
  const tasks = useMySportTasks();
  const ropeSessions = useTeacherRopeSessions();

  const adminCount = adminClasses.query.data?.items.length ?? 0;
  const teachingCount = teachingClasses.query.data?.items.length ?? 0;
  const totalClasses = adminCount + teachingCount;
  const taskCount = tasks.data?.items.length ?? 0;
  const sessionCount = ropeSessions.data?.items.length ?? 0;

  const goClasses = () => void navigate("/classes");
  const goRope = () => void navigate("/classes?tab=rope");
  const goPk = () => void navigate("/classes?tab=pk");

  const shortcuts: Shortcut[] = [
    {
      id: "control",
      label: "课堂群控",
      colorClass: "teacher-home-icon--emerald",
      action: goRope,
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
      label: "拍照考勤",
      colorClass: "teacher-home-icon--cyan",
      action: goRope,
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
      action: goRope,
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
      label: "跳绳 PK",
      colorClass: "teacher-home-icon--rose",
      action: goPk,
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
      id: "scores",
      label: "成绩录入",
      colorClass: "teacher-home-icon--amber",
      action: goClasses,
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
            d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
          />
        </svg>
      ),
    },
    {
      id: "task",
      label: "布置作业",
      colorClass: "teacher-home-icon--indigo",
      action: () => setShowTaskForm((v) => !v),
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
      id: "classes",
      label: "班级名单",
      colorClass: "teacher-home-icon--blue",
      action: goClasses,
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
            d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
          />
        </svg>
      ),
    },
    {
      id: "bind",
      label: "协助绑绳",
      colorClass: "teacher-home-icon--orange",
      action: goClasses,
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
  ];

  return (
    <div className="teacher-home">
      <section className="teacher-home-hero" aria-label="今日教学概览">
        <div className="teacher-home-hero-top">
          <div>
            <p className="teacher-home-hero-sub">
              {identity.orgName}
              {identity.departmentName ? ` · ${identity.departmentName}` : ""}
            </p>
            <h2>今日教学概览</h2>
          </div>
          <span className="teacher-home-hero-pill">
            任教 {totalClasses} 个班
          </span>
        </div>
        <div className="teacher-home-stats">
          <div className="teacher-home-stat">
            <strong>{taskCount}</strong>
            <span>运动任务</span>
          </div>
          <div className="teacher-home-stat">
            <strong>{sessionCount}</strong>
            <span>跳绳场次</span>
          </div>
          <div className="teacher-home-stat">
            <strong>{totalClasses}</strong>
            <span>今日排课</span>
          </div>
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
              <span>{item.label}</span>
            </Button>
          ))}
        </div>
      </section>

      <section aria-label="运动任务管理">
        <div className="teacher-home-section-head">
          <h3>我布置的运动任务</h3>
          <Button
            size="sm"
            variant={showTaskForm ? "ghost" : "primary"}
            onPress={() => setShowTaskForm((v) => !v)}
          >
            {showTaskForm ? "收起表单" : "布置新任务"}
          </Button>
        </div>
        {showTaskForm ? (
          <div className="teacher-home-form-wrap">
            <SportTaskForm onCreated={() => setShowTaskForm(false)} />
          </div>
        ) : null}
        <SportTasks />
      </section>
    </div>
  );
}
