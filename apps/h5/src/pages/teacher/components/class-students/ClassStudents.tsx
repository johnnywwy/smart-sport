import { Button, Input, Spinner } from "@heroui/react";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import {
  useClassStudents,
  useTeacherClasses,
} from "../../../../shared/hooks/mobile/use-teacher-classes";
import "./ClassStudents.css";

/**
 * 班级学生名单（T-214）：搜索只过滤服务端结果；每行仅姓名与学号，
 * 证件号、手机号不展示。本周完成情况待运动任务模块接入后在此补充。
 */
export function ClassStudents({
  kind,
  classId,
  className,
  onBack,
}: {
  kind: "admin" | "teaching";
  classId: string;
  className: string;
  onBack: () => void;
}) {
  const [keyword, setKeyword] = useState("");
  const { calendar } = useTeacherClasses();
  const query = useClassStudents(kind, classId, calendar, keyword);
  const items = query.data?.items ?? [];

  return (
    <section aria-label={`${className}学生名单`}>
      <div className="class-students-head">
        <Button variant="ghost" size="sm" onPress={onBack}>
          ‹ 返回班级
        </Button>
        <h2>{className}</h2>
      </div>
      <Input
        aria-label="搜索学生姓名或学号"
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
        placeholder="搜索姓名或学号"
      />
      {query.isLoading ? (
        <p className="class-students-state" role="status">
          <Spinner size="sm" /> 正在加载名单…
        </p>
      ) : query.isError ? (
        <div className="class-students-state" role="alert">
          <span>名单加载失败。</span>
          <Button
            variant="secondary"
            size="sm"
            onPress={() => void query.refetch()}
          >
            重试
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p className="class-students-state">这个班还没有学生。</p>
      ) : (
        <>
          <p className="class-students-count">共 {items.length} 人</p>
          <CellGroup>
            {items.map((item) => (
              <Cell
                key={item.id}
                title={item.name}
                value={item.studentNo}
                description={
                  item.className === className ? undefined : item.className
                }
              />
            ))}
          </CellGroup>
        </>
      )}
    </section>
  );
}
