import { Button, Input, Label, Spinner } from "@heroui/react";
import { createIdempotencyKey } from "@smart-sport/api-client";
import type { CreateRopeSession } from "@smart-sport/contracts";
import { useEffect, useMemo, useState } from "react";
import { useTeacherClasses } from "../../../../shared/hooks/mobile/use-teacher-classes";
import { useTeacherRopeActions } from "../../../../shared/hooks/mobile/use-teacher-rope";
import "./RopeSessionCreate.css";

type RopeSessionMode = CreateRopeSession["mode"];

const MODE_OPTIONS: { value: RopeSessionMode; label: string }[] = [
  { value: "countdown_60", label: "1分钟定时" },
  { value: "countdown_120", label: "2分钟耐力" },
  { value: "free", label: "自由跳" },
];

/**
 * 新建跳绳场次（1:1 还原设计稿方案 B createSession，接真实 T-235 接口）：
 * 严格三段式：场次名称 → 上课班级（3 列描边圆角卡片）→ 跳绳模式（3 列描边圆角卡片）→ 满宽翠绿按钮。
 * 选中班级或切换模式时自动拼接默认场次名称，用户手动编辑后保留输入。
 */
export function RopeSessionCreate({
  onCreated,
}: {
  onCreated: (sessionId: string) => void;
}) {
  const { calendarQuery, query } = useTeacherClasses();
  const actions = useTeacherRopeActions();
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [mode, setMode] = useState<RopeSessionMode>("countdown_60");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [idemKey] = useState(() => createIdempotencyKey());

  const academicYearId = calendarQuery.data?.academicYear?.id;
  const semesterId = calendarQuery.data?.semester?.id;
  const options = useMemo(
    () =>
      Array.from(
        new Map(
          (query.data?.items ?? []).map(
            (item) => [item.classId, item] as const,
          ),
        ).values(),
      ),
    [query.data?.items],
  );

  useEffect(() => {
    if (selected.size === 0 && options[0]) {
      setSelected(new Set([options[0].classId]));
    }
  }, [options, selected.size]);

  const firstSelectedClass = options.find((o) => selected.has(o.classId));
  const modeLabel =
    MODE_OPTIONS.find((o) => o.value === mode)?.label ?? "1分钟定时";

  useEffect(() => {
    if (titleTouched) return;
    if (firstSelectedClass) {
      setTitle(`${firstSelectedClass.className} · ${modeLabel}`);
    }
  }, [firstSelectedClass, modeLabel, titleTouched]);

  const toggle = (classId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(classId)) next.delete(classId);
      else next.add(classId);
      return next;
    });
  };

  const submit = () => {
    setError(null);
    if (!academicYearId || !semesterId) {
      setError("学校尚未设置当前学年学期，暂时无法建场。");
      return;
    }
    const finalTitle =
      title.trim() ||
      (firstSelectedClass
        ? `${firstSelectedClass.className} · ${modeLabel}`
        : "");
    if (!finalTitle) {
      setError("请填写场次名称。");
      return;
    }
    if (selected.size === 0) {
      setError("至少选择一个任教班级。");
      return;
    }
    actions.createSession.mutate(
      {
        body: {
          academicYearId,
          semesterId,
          sessionType: "practice",
          title: finalTitle,
          mode,
          classIds: [...selected],
        },
        idempotencyKey: idemKey,
      },
      {
        onSuccess: (result) => onCreated(result.id),
        onError: (caught) =>
          setError(
            caught instanceof Error ? caught.message : "建场失败，请重试。",
          ),
      },
    );
  };

  if (calendarQuery.isLoading || query.isLoading) {
    return (
      <p className="rope-session-create-state" role="status">
        <Spinner size="sm" /> 正在加载任教班级…
      </p>
    );
  }
  if (
    calendarQuery.isError ||
    query.isError ||
    !academicYearId ||
    !semesterId
  ) {
    return (
      <p className="rope-session-create-state">
        学校尚未设置当前学年学期，暂时无法新建跳绳场次。
      </p>
    );
  }

  return (
    <div className="rope-session-create">
      <div className="rope-session-create-field">
        <Label className="rope-session-create-label">场次名称</Label>
        <Input
          aria-label="场次名称"
          placeholder="如 初二(3)班 · 1分钟定时"
          className="rope-session-create-input"
          value={title}
          onChange={(e) => {
            setTitleTouched(true);
            setTitle(e.target.value);
          }}
        />
      </div>

      <div className="rope-session-create-field">
        <Label className="rope-session-create-label">上课班级</Label>
        {options.length === 0 ? (
          <p className="rope-session-create-hint">本学期还没有任教班级记录。</p>
        ) : (
          <div className="rope-session-create-grid">
            {options.map((item) => {
              const active = selected.has(item.classId);
              return (
                <Button
                  key={item.id}
                  variant="ghost"
                  aria-pressed={active}
                  className={
                    active
                      ? "rope-session-create-option rope-session-create-option--active"
                      : "rope-session-create-option"
                  }
                  onPress={() => toggle(item.classId)}
                >
                  {item.className}
                </Button>
              );
            })}
          </div>
        )}
      </div>

      <div className="rope-session-create-field">
        <Label className="rope-session-create-label">跳绳模式</Label>
        <div
          className="rope-session-create-grid"
          role="radiogroup"
          aria-label="跳绳模式"
        >
          {MODE_OPTIONS.map((o) => {
            const active = mode === o.value;
            return (
              <Button
                key={o.value}
                variant="ghost"
                aria-pressed={active}
                className={
                  active
                    ? "rope-session-create-option rope-session-create-option--active"
                    : "rope-session-create-option"
                }
                onPress={() => setMode(o.value)}
              >
                {o.label}
              </Button>
            );
          })}
        </div>
      </div>

      {error ? (
        <p className="rope-session-create-error" role="alert">
          {error}
        </p>
      ) : null}

      <Button
        variant="ghost"
        className="rope-session-create-submit"
        isDisabled={actions.createSession.isPending}
        onPress={submit}
      >
        {actions.createSession.isPending ? "建场中…" : "创建并进入课堂群控台 →"}
      </Button>
    </div>
  );
}
