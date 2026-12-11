import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { useClassStudents } from "../../../../shared/hooks/mobile/use-teacher-classes";
import { useTeacherClassScores } from "../../../../shared/hooks/mobile/use-teacher-scores";
import { ScoreEntryForm } from "../score-entry-form/ScoreEntryForm";
import "./ClassScoreEntry.css";

/**
 * 班级成绩录入与回看（T-225 拆出项）：点学生进入录入表单；
 * 列表只展示已录入记录（含未发布草稿），得分由服务端计算，不在前端算分。
 * 非任教班级不会出现在任教班级入口，单个学生录入仍由服务端复核任教关系。
 */
export function ClassScoreEntry({
  kind,
  classId,
  className,
  academicYearId,
  semesterId,
}: {
  kind: "admin" | "teaching";
  classId: string;
  className: string;
  academicYearId: string;
  semesterId: string;
}) {
  const [selected, setSelected] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const studentsQuery = useClassStudents(kind, classId, {
    academicYearId,
    semesterId,
  });
  const scoresQuery = useTeacherClassScores(kind, classId);
  const students = studentsQuery.data?.items ?? [];
  const scores = scoresQuery.data?.items ?? [];

  if (selected) {
    return (
      <section aria-label="录入成绩">
        <div className="class-score-entry-head">
          <Button variant="ghost" size="sm" onPress={() => setSelected(null)}>
            ‹ 返回学生名单
          </Button>
        </div>
        <ScoreEntryForm
          studentId={selected.id}
          studentLabel={selected.label}
          academicYearId={academicYearId}
          semesterId={semesterId}
          onRecorded={() => {
            void scoresQuery.refetch();
          }}
        />
      </section>
    );
  }

  return (
    <section aria-label={`${className}成绩`}>
      <h3 className="class-score-entry-title">成绩录入</h3>
      {studentsQuery.isPending ? (
        <p className="class-score-entry-state" role="status">
          <Spinner size="sm" /> 正在加载学生…
        </p>
      ) : studentsQuery.isError ? (
        <div className="class-score-entry-state" role="alert">
          <span>学生名单加载失败。</span>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void studentsQuery.refetch()}
          >
            重试
          </Button>
        </div>
      ) : students.length === 0 ? (
        <p className="class-score-entry-state">
          这个班还没有学生，暂时无法录入成绩。
        </p>
      ) : (
        <CellGroup>
          {students.map((student) => (
            <Cell
              key={student.id}
              title={student.name}
              value={student.studentNo}
              description="点按录入成绩"
              onPress={() =>
                setSelected({
                  id: student.id,
                  label: `${student.name}（${student.studentNo}）`,
                })
              }
            />
          ))}
        </CellGroup>
      )}

      <h3 className="class-score-entry-title">已录入成绩</h3>
      {scoresQuery.isPending ? (
        <p className="class-score-entry-state" role="status">
          <Spinner size="sm" /> 正在加载成绩…
        </p>
      ) : scoresQuery.isError ? (
        <div className="class-score-entry-state" role="alert">
          <span>成绩加载失败。</span>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void scoresQuery.refetch()}
          >
            重试
          </Button>
        </div>
      ) : scores.length === 0 ? (
        <p className="class-score-entry-state">本班还没有录入任何成绩。</p>
      ) : (
        <CellGroup>
          {scores.map((score) => (
            <Cell
              key={score.id}
              title={`${score.studentName} · ${score.sportItemName}`}
              value={score.published ? "已发布" : "未发布"}
              description={`${score.rawValue} ${score.unit} · 得分 ${score.score ?? "—"}`}
            />
          ))}
        </CellGroup>
      )}
    </section>
  );
}
