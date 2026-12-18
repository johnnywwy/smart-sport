import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { useTeacherClasses } from "../../../../shared/hooks/mobile/use-teacher-classes";
import "./TeacherClasses.css";

function formatSubjectLabel(subject: string | null | undefined) {
  if (!subject) return "体育";
  const lower = subject.trim().toLowerCase();
  if (lower === "pe" || lower === "homeroom" || lower === "sports") {
    return "体育";
  }
  return subject;
}

/**
 * 我任教的班级（对齐设计稿方案 B）：
 * 琥珀色小胶囊切换 行政班(N) / 教学班(N)；圆角白卡列表每项自带 录成绩 / 留作业 / 进群控 快捷入口。
 */
export function TeacherClasses({
  onOpenClass,
  onAssignHomework,
  onViewAlerts,
}: {
  onOpenClass: (
    kind: "admin" | "teaching",
    classId: string,
    className: string,
  ) => void;
  onAssignHomework?: () => void;
  onViewAlerts?: () => void;
}) {
  const [kind, setKind] = useState<"admin" | "teaching">("admin");
  const adminQuery = useTeacherClasses("admin");
  const teachingQuery = useTeacherClasses("teaching");
  const active = kind === "admin" ? adminQuery : teachingQuery;

  if (active.calendarQuery.isLoading || active.query.isLoading)
    return (
      <p className="teacher-classes-state" role="status">
        <Spinner size="sm" /> 正在加载我任教的班级…
      </p>
    );
  if (active.calendarQuery.isError || active.query.isError)
    return (
      <div className="teacher-classes-state" role="alert">
        <span>任教班级加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            void active.calendarQuery.refetch();
            void active.query.refetch();
          }}
        >
          重试
        </Button>
      </div>
    );
  if (
    !active.calendarQuery.data?.academicYear ||
    !active.calendarQuery.data?.semester
  )
    return (
      <p className="teacher-classes-state">
        学校尚未设置当前学年学期，暂时看不到任教班级。
      </p>
    );

  const dedupAdmin = Array.from(
    new Map(
      (adminQuery.query.data?.items ?? []).map((c) => [c.classId, c] as const),
    ).values(),
  );
  const dedupTeaching = Array.from(
    new Map(
      (teachingQuery.query.data?.items ?? []).map(
        (c) => [c.classId, c] as const,
      ),
    ).values(),
  );
  const adminCount = dedupAdmin.length;
  const teachingCount = dedupTeaching.length;
  const items = kind === "admin" ? dedupAdmin : dedupTeaching;

  return (
    <section aria-label="我任教的班级">
      <div
        className="teacher-classes-chips"
        role="tablist"
        aria-label="班级类型"
      >
        <Button
          variant="ghost"
          className={
            kind === "admin"
              ? "teacher-classes-chip teacher-classes-chip--active"
              : "teacher-classes-chip"
          }
          onPress={() => setKind("admin")}
        >
          行政班（{adminCount}）
        </Button>
        <Button
          variant="ghost"
          className={
            kind === "teaching"
              ? "teacher-classes-chip teacher-classes-chip--active"
              : "teacher-classes-chip"
          }
          onPress={() => setKind("teaching")}
        >
          教学班（{teachingCount}）
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="teacher-classes-state">
          本学期还没有{kind === "admin" ? "行政班" : "教学班"}任教记录。
        </p>
      ) : (
        <div className="teacher-classes-list">
          {items.map((item) => (
            <div key={item.id} className="teacher-classes-item">
              <Button
                variant="ghost"
                className="teacher-classes-item-head"
                onPress={() =>
                  onOpenClass(item.classKind, item.classId, item.className)
                }
              >
                <div className="teacher-classes-item-info">
                  <strong>{item.className}</strong>
                  <span>
                    {[
                      formatSubjectLabel(item.subject),
                      item.isHead ? "班主任" : "任课教师",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <span className="teacher-classes-item-arrow" aria-hidden="true">
                  ›
                </span>
              </Button>
              <div className="teacher-classes-item-actions">
                <Button
                  variant="ghost"
                  className="teacher-classes-mini-btn"
                  onPress={() =>
                    onOpenClass(item.classKind, item.classId, item.className)
                  }
                >
                  学生与绑绳
                </Button>
                {onAssignHomework ? (
                  <Button
                    variant="ghost"
                    className="teacher-classes-mini-btn"
                    onPress={onAssignHomework}
                  >
                    留作业
                  </Button>
                ) : null}
                {onViewAlerts ? (
                  <Button
                    variant="ghost"
                    className="teacher-classes-mini-btn"
                    onPress={onViewAlerts}
                  >
                    看预警
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
