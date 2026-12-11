import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import { useCurrentCalendar } from "../../shared/hooks/mobile/use-current-calendar";
import { useSession } from "../../shared/stores/session";
import { ClassScoreEntry } from "./components/class-score-entry/ClassScoreEntry";
import { ClassStudents } from "./components/class-students/ClassStudents";
import { SportTaskForm } from "./components/sport-task-form/SportTaskForm";
import { SportTasks } from "./components/sport-tasks/SportTasks";
import { TeacherClasses } from "./components/teacher-classes/TeacherClasses";
import "./TeacherClassesPage.css";

type OpenClass = {
  kind: "admin" | "teaching";
  classId: string;
  className: string;
};

/**
 * 教师班级页（T-214）：只列本人任教的行政班与教学班，点班进学生名单。
 * 名单只展示姓名与学号，证件号与手机号不下发。
 * 点进班级后同页提供成绩录入与已录入回看（T-225 拆出项），
 * 学年学期未设置时只提示，不渲染录入表单。
 */
export function TeacherClassesPage() {
  const identity = useSession((s) => s.currentIdentity);
  const queryClient = useQueryClient();
  const [openClass, setOpenClass] = useState<OpenClass | null>(null);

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
        </main>
      </PullRefresh>
    </MobileShell>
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
