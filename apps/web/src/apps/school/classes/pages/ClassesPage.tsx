import { Button, Spinner } from "@heroui/react";
import type { ReactNode } from "react";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { ClassWorkspace } from "../components/class-workspace/ClassWorkspace";
import "./ClassesPage.css";
export function ClassesPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  const academic = useAcademicSelection(identityId);
  return (
    <section className="classes-page">
      {academic.status.loading ||
      academic.status.error ||
      !academic.queryPeriod ? (
        <>
          <header className="classes-heading">
            <h1>班级管理</h1>
            {schoolPicker}
          </header>
          <div
            className="classes-state"
            role={academic.status.error ? "alert" : "status"}
          >
            {academic.status.loading ? (
              <>
                <Spinner size="sm" />
                正在加载学年学期…
              </>
            ) : academic.status.error ? (
              <>
                学年学期加载失败。
                <Button variant="secondary" onPress={academic.status.retry}>
                  重试
                </Button>
              </>
            ) : (
              <>尚未设置当前学年学期，请先由管理员配置。</>
            )}
          </div>
        </>
      ) : (
        <ClassWorkspace
          key={JSON.stringify([identityId, schoolId, academic.queryPeriod])}
          identityId={identityId}
          schoolId={schoolId}
          period={academic.queryPeriod}
          schoolPicker={schoolPicker}
        />
      )}
    </section>
  );
}
