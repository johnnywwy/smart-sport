import { Button } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useTeacherClasses } from "../../../../shared/hooks/mobile/use-teacher-classes";
import { useTeacherRopeSessions } from "../../../../shared/hooks/mobile/use-teacher-rope";
import { useMySportTasks } from "../../../../shared/hooks/mobile/use-teacher-sports";
import { SportTaskForm } from "../sport-task-form/SportTaskForm";
import { SportTasks } from "../sport-tasks/SportTasks";
import "./TeacherHome.css";

/**
 * 教师移动端首页（Bento 工作台版）：
 * - 顶部活力渐变卡展示身份与真实教学概览（任教班数 / 跳绳场次 / 运动任务），不把跳绳设备在线塞在首页；
 * - 今日排课与上课节数摘要；
 * - 快捷教学入口跳转班级/群控/PK，布置运动任务按需展开，下方承接我布置的运动任务列表。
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

  return (
    <div className="teacher-home">
      <section className="teacher-home-hero" aria-label="教师教学概览">
        <div className="teacher-home-hero-top">
          <div>
            <h2>{identity.orgName}</h2>
            <p>
              {[identity.departmentName, identity.title]
                .filter(Boolean)
                .join(" · ") || "体育教学移动工作台"}
            </p>
          </div>
        </div>
        <div className="teacher-home-stats">
          <div className="teacher-home-stat">
            <strong>{totalClasses}</strong>
            <span>任教班级</span>
          </div>
          <div className="teacher-home-stat">
            <strong>{sessionCount}</strong>
            <span>跳绳场次</span>
          </div>
          <div className="teacher-home-stat">
            <strong>{taskCount}</strong>
            <span>运动任务</span>
          </div>
        </div>
      </section>

      <section className="teacher-home-schedule-card" aria-label="今日排课">
        <div className="teacher-home-schedule-row">
          <h3 style={{ margin: 0, fontSize: 15 }}>今日排课</h3>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void navigate("/classes")}
          >
            进入班级与群控
          </Button>
        </div>
        <p className="teacher-home-schedule-desc">
          {totalClasses > 0
            ? `当前共任教 ${totalClasses} 个班级（行政班 ${adminCount} · 教学班 ${teachingCount}），可直接进入班级点名、协助绑绳、录成绩或开启跳绳群控。`
            : "暂未分配任教班级，请联系学校管理员在后台配置任课安排。"}
        </p>
      </section>

      <section aria-label="常用教学入口">
        <div className="teacher-home-section-head">
          <h3>常用教学工具</h3>
        </div>
        <div className="teacher-home-quick-grid">
          <div className="teacher-home-quick-card">
            <div>
              <strong>班级名单与绑绳</strong>
              <br />
              <span>查看学生、协助绑定自购绳、录成绩</span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void navigate("/classes")}
            >
              打开班级
            </Button>
          </div>
          <div className="teacher-home-quick-card">
            <div>
              <strong>跳绳群控与 PK</strong>
              <br />
              <span>建场考勤、扫码投屏、跨班连麦 PK</span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void navigate("/classes")}
            >
              进入控场
            </Button>
          </div>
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
