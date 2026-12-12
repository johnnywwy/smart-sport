import { Button, Input, Label, Spinner } from "@heroui/react";
import { createIdempotencyKey } from "@smart-sport/api-client";
import type { CreateRopeSession } from "@smart-sport/contracts";
import { useState } from "react";
import { useTeacherClasses } from "../../../../shared/hooks/mobile/use-teacher-classes";
import { useTeacherRopeActions } from "../../../../shared/hooks/mobile/use-teacher-rope";
import "./RopeSessionCreate.css";

type RopeSessionType = CreateRopeSession["sessionType"];
type RopeSessionMode = CreateRopeSession["mode"];

const TYPE_OPTIONS: { value: RopeSessionType; label: string }[] = [
  { value: "practice", label: "练习" },
  { value: "test", label: "测试" },
  { value: "competition", label: "比赛" },
];

const MODE_OPTIONS: { value: RopeSessionMode; label: string }[] = [
  { value: "countdown_60", label: "60 秒计时" },
  { value: "countdown_120", label: "120 秒计时" },
  { value: "free", label: "自由练" },
  { value: "target_count", label: "目标计数" },
];

/**
 * 新建跳绳场次（T-235）：只列本人任教班级（服务端范围），
 * 模式与类型按契约枚举；目标计数模式必须填目标值。创建成功回调进群控台。
 */
export function RopeSessionCreate({
  onCreated,
}: {
  onCreated: (sessionId: string) => void;
}) {
  const { calendarQuery, query } = useTeacherClasses();
  const actions = useTeacherRopeActions();
  const [title, setTitle] = useState("");
  const [sessionType, setSessionType] = useState<RopeSessionType>("practice");
  const [mode, setMode] = useState<RopeSessionMode>("countdown_60");
  const [targetText, setTargetText] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [idemKey] = useState(() => createIdempotencyKey());

  const academicYearId = calendarQuery.data?.academicYear?.id;
  const semesterId = calendarQuery.data?.semester?.id;
  const options = query.data?.items ?? [];
  const targetValue = Number(targetText);
  const targetValid =
    mode !== "target_count" ||
    (Number.isInteger(targetValue) &&
      targetValue > 0 &&
      targetValue <= 10000000);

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
    if (!title.trim()) {
      setError("请填写场次标题，如“初二三班跳绳练习”。");
      return;
    }
    if (!targetValid) {
      setError("目标计数模式必须填写正整数目标值。");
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
          sessionType,
          title: title.trim(),
          mode,
          targetValue: mode === "target_count" ? targetValue : undefined,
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
        <Label>场次标题</Label>
        <Input
          aria-label="场次标题"
          placeholder="如 初二三班跳绳练习"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="rope-session-create-field">
        <Label>场次类型</Label>
        <div
          className="rope-session-create-row"
          role="radiogroup"
          aria-label="场次类型"
        >
          {TYPE_OPTIONS.map((o) => (
            <Button
              key={o.value}
              variant={sessionType === o.value ? "primary" : "outline"}
              aria-pressed={sessionType === o.value}
              className="rope-session-create-chip"
              onPress={() => setSessionType(o.value)}
            >
              {o.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="rope-session-create-field">
        <Label>计时模式</Label>
        <div
          className="rope-session-create-row"
          role="radiogroup"
          aria-label="计时模式"
        >
          {MODE_OPTIONS.map((o) => (
            <Button
              key={o.value}
              variant={mode === o.value ? "primary" : "outline"}
              aria-pressed={mode === o.value}
              className="rope-session-create-chip"
              onPress={() => setMode(o.value)}
            >
              {o.label}
            </Button>
          ))}
        </div>
      </div>
      {mode === "target_count" ? (
        <div className="rope-session-create-field">
          <Label>目标次数</Label>
          <Input
            aria-label="目标次数"
            inputMode="numeric"
            placeholder="如 180"
            value={targetText}
            onChange={(e) => setTargetText(e.target.value)}
          />
        </div>
      ) : null}
      <div className="rope-session-create-field">
        <Label>任教班级（多选）</Label>
        {options.length === 0 ? (
          <p className="rope-session-create-hint">本学期还没有任教班级记录。</p>
        ) : (
          <div className="rope-session-create-classes">
            {options.map((item) => {
              const active = selected.has(item.classId);
              return (
                <Button
                  key={item.id}
                  variant={active ? "primary" : "outline"}
                  aria-pressed={active}
                  className="rope-session-create-class"
                  onPress={() => toggle(item.classId)}
                >
                  {item.className} ·{" "}
                  {item.classKind === "admin" ? "行政班" : "教学班"}
                </Button>
              );
            })}
          </div>
        )}
      </div>
      {error ? (
        <p className="rope-session-create-error" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        className="rope-session-create-submit"
        isDisabled={actions.createSession.isPending}
        onPress={submit}
      >
        {actions.createSession.isPending ? "建场中…" : "新建跳绳场次"}
      </Button>
    </div>
  );
}
