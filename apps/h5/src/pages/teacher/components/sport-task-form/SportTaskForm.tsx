import {
  Button,
  Input,
  Label,
  ListBox,
  Select,
  Spinner,
  TextField,
} from "@heroui/react";
import type {
  CreateSportTask,
  SportItem,
  SportTaskClassOption,
} from "@smart-sport/contracts";
import { useMemo, useState } from "react";
import { useSportItems } from "../../../../shared/hooks/mobile/use-student-sports";
import {
  useCreateSportTask,
  useSportClassOptions,
} from "../../../../shared/hooks/mobile/use-teacher-sports";
import "./SportTaskForm.css";

/** 上海时区日期时间转 datetime-local 输入值（YYYY-MM-DDTHH:mm）。 */
function toLocalInput(iso: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** datetime-local 值（按上海时区理解）转 ISO 时间戳。 */
function fromLocalInput(value: string) {
  if (!value) return "";
  const date = new Date(`${value}:00+08:00`);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/**
 * 教师布置运动任务表单（T-223）：只能选本人任教班级（服务端 class-options），
 * 项目取字典，截止时间必须晚于现在；提交失败在表单内就地提示并保留草稿。
 */
export function SportTaskForm({ onCreated }: { onCreated: () => void }) {
  const itemsQuery = useSportItems();
  const {
    calendarQuery,
    query: optionsQuery,
    academicYearId,
    semesterId,
  } = useSportClassOptions();
  const create = useCreateSportTask();
  const [sportItemCode, setSportItemCode] = useState("");
  const [requirementType, setRequirementType] =
    useState<CreateSportTask["requirementType"]>("count");
  const [requirementText, setRequirementText] = useState("");
  const [deadlineText, setDeadlineText] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const sportItems: SportItem[] = itemsQuery.data ?? [];
  const classOptions: SportTaskClassOption[] = optionsQuery.data ?? [];
  const requirementValue = Number(requirementText);
  const requirementValid =
    Number.isInteger(requirementValue) &&
    requirementValue > 0 &&
    requirementValue <= 1000000;
  const deadlineIso = useMemo(
    () => fromLocalInput(deadlineText),
    [deadlineText],
  );
  const deadlineValid = Boolean(
    deadlineIso && new Date(deadlineIso).getTime() > Date.now(),
  );
  const canSubmit =
    Boolean(academicYearId && semesterId) &&
    sportItemCode.length > 0 &&
    requirementValid &&
    deadlineValid &&
    selected.size > 0 &&
    !create.isPending;

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const submit = () => {
    setError(null);
    if (!academicYearId || !semesterId) {
      setError("学校尚未设置当前学年学期，暂时无法布置。");
      return;
    }
    if (!sportItemCode) {
      setError("请选择运动项目。");
      return;
    }
    if (!requirementValid) {
      setError(
        requirementType === "duration"
          ? "请输入正整数秒数。"
          : "请输入正整数次数。",
      );
      return;
    }
    if (!deadlineValid) {
      setError("截止时间必须晚于当前时间。");
      return;
    }
    if (selected.size === 0) {
      setError("至少选择一个任教班级。");
      return;
    }
    const targets = classOptions
      .filter((o) => selected.has(`${o.classKind}:${o.classId}`))
      .map((o) => ({ classKind: o.classKind, classId: o.classId }));
    create.mutate(
      {
        academicYearId,
        semesterId,
        sportItemCode,
        requirementType,
        requirementValue,
        deadline: deadlineIso,
        targets,
      },
      {
        onSuccess: () => {
          setRequirementText("");
          setDeadlineText("");
          setSelected(new Set());
          onCreated();
        },
        onError: (caught) => {
          setError(
            caught instanceof Error ? caught.message : "布置失败，请稍后重试。",
          );
        },
      },
    );
  };

  if (
    calendarQuery.isLoading ||
    itemsQuery.isLoading ||
    optionsQuery.isLoading
  ) {
    return (
      <p className="sport-task-form-state" role="status">
        <Spinner size="sm" /> 正在加载布置表单…
      </p>
    );
  }
  if (calendarQuery.isError || !academicYearId || !semesterId) {
    return (
      <p className="sport-task-form-state">
        学校尚未设置当前学年学期，暂时无法布置运动任务。
      </p>
    );
  }
  if (itemsQuery.isError || optionsQuery.isError) {
    return (
      <div className="sport-task-form-state" role="alert">
        <span>布置表单加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            void itemsQuery.refetch();
            void optionsQuery.refetch();
          }}
        >
          重试
        </Button>
      </div>
    );
  }

  return (
    <div className="sport-task-form">
      <div className="sport-task-form-field">
        <Label>运动项目</Label>
        <Select
          aria-label="运动项目"
          value={sportItemCode || null}
          onChange={(value) =>
            setSportItemCode(value == null ? "" : String(value))
          }
          placeholder="请选择运动项目"
        >
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {sportItems.map((item) => (
                <ListBox.Item
                  key={item.code}
                  id={item.code}
                  textValue={`${item.name}（${item.unit}）`}
                >
                  {item.name}（{item.unit}）
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>
      <div className="sport-task-form-field">
        <Label>要求类型</Label>
        <div
          className="sport-task-form-segments"
          role="radiogroup"
          aria-label="要求类型"
        >
          <Button
            variant={requirementType === "count" ? "primary" : "outline"}
            aria-pressed={requirementType === "count"}
            className="sport-task-form-segment"
            onPress={() => setRequirementType("count")}
          >
            按次数
          </Button>
          <Button
            variant={requirementType === "duration" ? "primary" : "outline"}
            aria-pressed={requirementType === "duration"}
            className="sport-task-form-segment"
            onPress={() => setRequirementType("duration")}
          >
            按秒数
          </Button>
        </div>
      </div>
      <TextField isInvalid={requirementText !== "" && !requirementValid}>
        <Label>要求值（{requirementType === "duration" ? "秒" : "次"}）</Label>
        <Input
          inputMode="numeric"
          placeholder={requirementType === "duration" ? "如 300" : "如 100"}
          value={requirementText}
          onChange={(event) => setRequirementText(event.target.value)}
        />
      </TextField>
      <TextField isInvalid={deadlineText !== "" && !deadlineValid}>
        <Label>截止时间</Label>
        <Input
          type="datetime-local"
          value={deadlineText}
          onChange={(event) => setDeadlineText(event.target.value)}
        />
      </TextField>
      <div className="sport-task-form-field">
        <Label>布置班级（只显示本人任教班级）</Label>
        {classOptions.length === 0 ? (
          <p className="sport-task-form-hint">本学期还没有可布置的任教班级。</p>
        ) : (
          <div className="sport-task-form-classes">
            {classOptions.map((option) => {
              const key = `${option.classKind}:${option.classId}`;
              const active = selected.has(key);
              return (
                <Button
                  key={key}
                  variant={active ? "primary" : "outline"}
                  aria-pressed={active}
                  className="sport-task-form-class"
                  onPress={() => toggle(key)}
                >
                  {option.className} ·{" "}
                  {option.classKind === "admin" ? "行政班" : "教学班"} ·{" "}
                  {option.studentCount} 人
                </Button>
              );
            })}
          </div>
        )}
      </div>
      {error ? (
        <p className="sport-task-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        className="sport-task-form-submit"
        isDisabled={!canSubmit}
        onPress={submit}
      >
        {create.isPending ? "布置中…" : "布置任务"}
      </Button>
      <p className="sport-task-form-hint">
        默认截止示例格式为上海时间；选好项目、要求值、班级并填晚于当前的截止时间后可布置。
        当前时间为 {toLocalInput(new Date().toISOString()).replace("T", " ")}。
      </p>
    </div>
  );
}
