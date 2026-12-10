import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { useTeacherClasses } from "../../../../shared/hooks/mobile/use-teacher-classes";
import "./TeacherClasses.css";

/**
 * 我任教的班级（T-214）：行政班与教学班分段切换，只列本人任教的班级
 * （范围由服务端按登录身份计算），显示科目与人数；无课表时首页此区替代。
 */
export function TeacherClasses({
  onOpenClass,
}: {
  onOpenClass: (
    kind: "admin" | "teaching",
    classId: string,
    className: string,
  ) => void;
}) {
  const [kind, setKind] = useState<"admin" | "teaching">("admin");
  const { calendarQuery, query } = useTeacherClasses(kind);

  if (calendarQuery.isLoading || query.isLoading)
    return (
      <p className="teacher-classes-state" role="status">
        <Spinner size="sm" /> 正在加载我任教的班级…
      </p>
    );
  if (calendarQuery.isError || query.isError)
    return (
      <div className="teacher-classes-state" role="alert">
        <span>任教班级加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            void calendarQuery.refetch();
            void query.refetch();
          }}
        >
          重试
        </Button>
      </div>
    );
  if (!calendarQuery.data?.academicYear || !calendarQuery.data?.semester)
    return (
      <p className="teacher-classes-state">
        学校尚未设置当前学年学期，暂时看不到任教班级。
      </p>
    );

  const items = query.data?.items ?? [];
  return (
    <section aria-label="我任教的班级">
      <div
        className="teacher-classes-segments"
        role="tablist"
        aria-label="班级类型"
      >
        <Button
          variant={kind === "admin" ? "primary" : "outline"}
          aria-pressed={kind === "admin"}
          className="teacher-classes-segment"
          onPress={() => setKind("admin")}
        >
          行政班
        </Button>
        <Button
          variant={kind === "teaching" ? "primary" : "outline"}
          aria-pressed={kind === "teaching"}
          className="teacher-classes-segment"
          onPress={() => setKind("teaching")}
        >
          教学班
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="teacher-classes-state">
          本学期还没有{kind === "admin" ? "行政班" : "教学班"}任教记录。
        </p>
      ) : (
        <CellGroup>
          {items.map((item) => (
            <Cell
              key={item.id}
              title={item.className}
              value={item.subject}
              description={item.isHead ? "班主任" : undefined}
              onPress={() =>
                onOpenClass(item.classKind, item.classId, item.className)
              }
            />
          ))}
        </CellGroup>
      )}
    </section>
  );
}
