import { Button, ListBox, SearchField, Spinner } from "@heroui/react";
import { useState } from "react";
import type { ScoreScope } from "../../hooks/score-requests";
import { useScoreStudentOptions } from "../../hooks/use-scores";
import { studentOptionLabel } from "../../score-state";
import "./ScoreStudentPicker.css";

/**
 * 录入选学生：复用学生列表接口（后端已按任教范围收窄）与 HeroUI
 * SearchField/ListBox；搜索确认后才请求，不在每次输入时打接口。
 */
export function ScoreStudentPicker({
  scope,
  value,
  disabled,
  invalid,
  errorId,
  onChange,
}: {
  scope: ScoreScope;
  value: unknown;
  disabled: boolean;
  invalid: boolean;
  errorId: string;
  onChange: (value: unknown) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [submitted, setSubmitted] = useState("");
  const query = useScoreStudentOptions(scope, submitted);
  const options = query.data?.items ?? [];
  const selectedId = typeof value === "string" ? value : "";
  const selected = options.find((student) => student.id === selectedId);
  return (
    <div className="score-student-picker">
      <div className="score-student-picker-search">
        <SearchField
          aria-label="搜索学生"
          value={keyword}
          onChange={setKeyword}
          isDisabled={disabled}
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="输入姓名或学号搜索" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <Button
          size="sm"
          variant="secondary"
          isDisabled={disabled}
          onPress={() => setSubmitted(keyword.trim())}
        >
          搜索
        </Button>
      </div>
      {selected ? (
        <p className="score-student-picker-current">
          已选：{studentOptionLabel(selected)}
        </p>
      ) : null}
      {query.isPending ? (
        <p className="score-student-picker-state">
          <Spinner size="sm" /> 正在加载学生…
        </p>
      ) : query.isError ? (
        <div className="score-student-picker-state">
          <span>学生加载失败。</span>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void query.refetch()}
          >
            重试
          </Button>
        </div>
      ) : options.length === 0 ? (
        <p className="score-student-picker-state">暂无可选学生</p>
      ) : (
        <ListBox
          aria-label="学生列表"
          selectionMode="single"
          selectedKeys={selectedId ? [selectedId] : []}
          onSelectionChange={(keys) => {
            const next = keys instanceof Set ? [...keys][0] : undefined;
            if (typeof next === "string" || typeof next === "number")
              onChange(String(next));
          }}
        >
          {options.map((student) => (
            <ListBox.Item key={student.id} id={student.id}>
              {studentOptionLabel(student)}
            </ListBox.Item>
          ))}
        </ListBox>
      )}
      {invalid ? (
        <p id={errorId} className="score-student-picker-error" role="alert">
          请选择要录入成绩的学生
        </p>
      ) : null}
    </div>
  );
}
