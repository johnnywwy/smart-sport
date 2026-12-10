import { useState } from "react";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import { useSession } from "../../shared/stores/session";
import { ClassStudents } from "./components/class-students/ClassStudents";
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
 */
export function TeacherClassesPage() {
  const identity = useSession((s) => s.currentIdentity);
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
        </main>
      </MobileShell>
    );
  }

  return (
    <MobileShell title="班级" identityType={identity?.type}>
      <PullRefresh onRefresh={async () => {}}>
        <main className="teacher-classes-page">
          <TeacherClasses
            onOpenClass={(kind, classId, className) =>
              setOpenClass({ kind, classId, className })
            }
          />
        </main>
      </PullRefresh>
    </MobileShell>
  );
}
