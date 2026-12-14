import { Button, Spinner } from "@heroui/react";
import { useEffect, useMemo, useState } from "react";
import { useClassStudents } from "../../../../shared/hooks/mobile/use-teacher-classes";
import {
  useRopeSessionAttendance,
  useTeacherRopeActions,
} from "../../../../shared/hooks/mobile/use-teacher-rope";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./RopeAttendance.css";
import {
  ATTENDANCE_STATE_LABEL,
  type AttendanceCycleState,
  nextAttendanceState,
} from "../rope-console/rope-console-logic";

/**
 * 随堂考勤子页（1:1 还原设计稿方案 B attendance，接真实 T-232 考勤接口）：
 * 翡翠 Hero 汇总实到/见习/缺勤；点学生卡在 出勤 → 见习(leave) → 缺勤 间循环，
 * 「保存考勤并进入群控」逐人提交人工考勤（method=manual，无照片依赖）后进群控台。
 * AI 拍照点名在设计稿中即为 comingSoon 扩展项，点击同样提示敬请期待
 * （真实拍照考勤通道保留在群控台内，见 RopeConsole 照片入口）。
 */
export function RopeAttendance({
  sessionId,
  classKind,
  classId,
  className,
  calendar,
  onSaved,
  onBackToClassroom,
}: {
  sessionId: string;
  classKind: "admin" | "teaching";
  classId: string;
  className: string;
  calendar: { academicYearId: string; semesterId: string };
  onSaved: () => void;
  onBackToClassroom: () => void;
}) {
  const actions = useTeacherRopeActions();
  const studentsQuery = useClassStudents(classKind, classId, calendar);
  const attendanceQuery = useRopeSessionAttendance(sessionId);
  const [draft, setDraft] = useState<Record<string, AttendanceCycleState>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const students = useMemo(
    () =>
      (studentsQuery.data?.items ?? []).map((s) => ({
        id: s.id,
        name: s.name,
      })),
    [studentsQuery.data],
  );

  // 服务端已有考勤回填草稿：present/late→出勤，leave→见习，absent→缺勤；未考勤默认出勤。
  useEffect(() => {
    if (!students.length || !attendanceQuery.data) return;
    const byStudent = new Map(
      (attendanceQuery.data.items ?? []).map((a) => [a.studentId, a]),
    );
    setDraft((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const next: Record<string, AttendanceCycleState> = {};
      for (const student of students) {
        const saved = byStudent.get(student.id);
        next[student.id] =
          saved?.status === "absent"
            ? "absent"
            : saved?.status === "leave"
              ? "leave"
              : "present";
      }
      return next;
    });
  }, [students, attendanceQuery.data]);

  const counts = useMemo(() => {
    const tally = { present: 0, leave: 0, absent: 0 };
    for (const student of students) {
      const state = draft[student.id] ?? "present";
      tally[state] += 1;
    }
    return tally;
  }, [students, draft]);

  const cycle = (studentId: string) =>
    setDraft((prev) => ({
      ...prev,
      [studentId]: nextAttendanceState(prev[studentId] ?? "present"),
    }));

  const save = async () => {
    setError("");
    setSaving(true);
    try {
      for (const student of students) {
        await actions.submitAttendance.mutateAsync({
          sessionId,
          body: {
            studentId: student.id,
            status: draft[student.id] ?? "present",
            method: "manual",
          },
        });
      }
      useApiEvents
        .getState()
        .notifySuccess("考勤已保存，正在进入课堂群控台", "保存成功");
      onSaved();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "考勤保存失败，请重试。",
      );
    } finally {
      setSaving(false);
    }
  };

  const comingSoon = () =>
    useApiEvents
      .getState()
      .notifySuccess("「AI 拍照识别点名」正在开发中，敬请期待", "敬请期待");

  if (studentsQuery.isPending || attendanceQuery.isPending) {
    return (
      <p className="rope-attendance-state" role="status">
        <Spinner size="sm" /> 正在加载班级名单…
      </p>
    );
  }
  if (studentsQuery.isError || attendanceQuery.isError) {
    return (
      <div className="rope-attendance-state" role="alert">
        <span>考勤信息加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            void studentsQuery.refetch();
            void attendanceQuery.refetch();
          }}
        >
          重试
        </Button>
      </div>
    );
  }

  return (
    <section className="rope-attendance" aria-label="随堂考勤">
      <div className="rope-attendance-hero">
        <div className="rope-attendance-hero-top">
          <div>
            <p>{className} · 随堂考勤</p>
            <h2>到课点名与见习剔除分母</h2>
          </div>
          <Button
            variant="ghost"
            className="rope-attendance-ai-btn"
            onPress={comingSoon}
          >
            📷 AI 拍照点名
          </Button>
        </div>
        <div className="rope-attendance-stats">
          <div className="rope-attendance-stat">
            <strong className="tabular-nums">{counts.present}</strong>
            <span>实到参训</span>
          </div>
          <div className="rope-attendance-stat">
            <strong className="tabular-nums">{counts.leave}</strong>
            <span>见习免算</span>
          </div>
          <div className="rope-attendance-stat">
            <strong className="tabular-nums">{counts.absent}</strong>
            <span>缺勤</span>
          </div>
        </div>
      </div>

      <div className="rope-attendance-card">
        <div className="rope-attendance-card-head">
          <h3>点学生切换状态</h3>
          <span>出勤 → 见习 → 缺勤</span>
        </div>
        {students.length === 0 ? (
          <p className="rope-attendance-state">这个班还没有学生。</p>
        ) : (
          <div className="rope-attendance-grid">
            {students.map((student) => {
              const state = draft[student.id] ?? "present";
              const badgeClass =
                state === "present"
                  ? "rope-attendance-badge rope-attendance-badge--present"
                  : state === "leave"
                    ? "rope-attendance-badge rope-attendance-badge--leave"
                    : "rope-attendance-badge rope-attendance-badge--absent";
              return (
                <Button
                  key={student.id}
                  variant="ghost"
                  className="rope-attendance-chip"
                  aria-label={`${student.name}，当前${ATTENDANCE_STATE_LABEL[state]}，点按切换状态`}
                  onPress={() => cycle(student.id)}
                >
                  <span className="rope-attendance-chip-name">
                    {student.name}
                  </span>
                  <span className={badgeClass}>
                    {ATTENDANCE_STATE_LABEL[state]}
                  </span>
                </Button>
              );
            })}
          </div>
        )}
        {error ? (
          <p className="rope-attendance-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button
          variant="primary"
          className="rope-attendance-save"
          isDisabled={saving || students.length === 0}
          onPress={() => void save()}
        >
          {saving ? <Spinner size="sm" /> : null}
          保存考勤并进入群控 →
        </Button>
        <Button
          variant="ghost"
          className="rope-attendance-back"
          onPress={onBackToClassroom}
        >
          先回课堂，随后再考勤
        </Button>
      </div>
    </section>
  );
}
