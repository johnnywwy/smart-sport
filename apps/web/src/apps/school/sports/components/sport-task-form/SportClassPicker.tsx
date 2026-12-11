import { Button, Label } from "@heroui/react";
import type { SportTaskClassOption } from "@smart-sport/contracts";
import "./SportClassPicker.css";

/**
 * 任教班级多选（后台布置表单）：只显示服务端返回的本人任教班级，
 * 选中态用 HeroUI Button 深色底，未选保留浅色底。
 */
export function SportClassPicker({
  options,
  value,
  disabled,
  invalid,
  errorId,
  onChange,
}: {
  options: readonly SportTaskClassOption[];
  value: unknown;
  disabled: boolean;
  invalid: boolean;
  errorId: string;
  onChange: (value: unknown) => void;
}) {
  const selected = Array.isArray(value) ? (value as string[]) : [];
  const toggle = (key: string) => {
    const next = selected.includes(key)
      ? selected.filter((item) => item !== key)
      : [...selected, key];
    onChange(next);
  };
  if (options.length === 0) {
    return (
      <p
        className="sport-class-picker-empty"
        id={errorId}
        role={invalid ? "alert" : undefined}
      >
        本学期还没有可布置的任教班级。
      </p>
    );
  }
  return (
    <div className="sport-class-picker" id={errorId}>
      {options.map((option) => {
        const key = `${option.classKind}:${option.classId}`;
        const active = selected.includes(key);
        return (
          <Button
            key={key}
            variant={active ? "primary" : "outline"}
            aria-pressed={active}
            isDisabled={disabled}
            className="sport-class-picker-item"
            onPress={() => toggle(key)}
          >
            {option.className} ·{" "}
            {option.classKind === "admin" ? "行政班" : "教学班"} ·{" "}
            {option.studentCount} 人
          </Button>
        );
      })}
      <span className="sport-class-picker-hint">
        <Label>已选 {selected.length} 个班级</Label>
      </span>
    </div>
  );
}
