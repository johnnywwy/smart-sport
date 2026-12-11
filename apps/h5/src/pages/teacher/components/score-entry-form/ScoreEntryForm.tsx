import {
  Button,
  Input,
  Label,
  ListBox,
  Select,
  Spinner,
  TextField,
} from "@heroui/react";
import { useState } from "react";
import {
  useCreateScoreRecord,
  useScoreItems,
} from "../../../../shared/hooks/mobile/use-teacher-scores";
import "./ScoreEntryForm.css";

/**
 * H5 教师录入成绩（T-225 拆出项）：选学生、选本校已启用项目、填原始成绩；
 * 是否发布默认不发布，录入后由服务端按标准算分。重复、非任教、无标准等
 * 错误在表单内就地提示并保留已填内容，成功后失效移动端查询。
 */
export function ScoreEntryForm({
  studentId,
  studentLabel,
  academicYearId,
  semesterId,
  onRecorded,
}: {
  studentId: string;
  studentLabel: string;
  academicYearId: string;
  semesterId: string;
  onRecorded?: () => void;
}) {
  const itemsQuery = useScoreItems();
  const create = useCreateScoreRecord();
  const [sportItemCode, setSportItemCode] = useState("");
  const [rawValueText, setRawValueText] = useState("");
  const [published, setPublished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const items = itemsQuery.data ?? [];
  const rawValue = Number(rawValueText);
  const rawValid =
    rawValueText.trim() !== "" &&
    Number.isFinite(rawValue) &&
    rawValue >= 0 &&
    rawValue <= 1000000;
  const canSubmit =
    Boolean(academicYearId && semesterId) &&
    sportItemCode.length > 0 &&
    rawValid &&
    !create.isPending;

  const submit = () => {
    setError(null);
    setDone(null);
    if (!sportItemCode) {
      setError("请选择体测项目。");
      return;
    }
    if (!rawValid) {
      setError("请输入非负原始成绩。");
      return;
    }
    create.mutate(
      {
        studentId,
        academicYearId,
        semesterId,
        sportItemCode,
        rawValue,
        published,
      },
      {
        onSuccess: (result) => {
          setRawValueText("");
          setDone(
            result.score === null
              ? "成绩已录入，暂无匹配标准，未算出得分。"
              : `成绩已录入：${result.score} 分${result.level ? `（${result.level}）` : ""}，${result.published ? "已发布" : "未发布"}。`,
          );
          onRecorded?.();
        },
        onError: (caught) => {
          setError(
            caught instanceof Error ? caught.message : "录入失败，请稍后重试。",
          );
        },
      },
    );
  };

  if (!academicYearId || !semesterId) {
    return (
      <p className="score-entry-form-state">
        学校尚未设置当前学年学期，暂时无法录入成绩。
      </p>
    );
  }
  if (itemsQuery.isPending) {
    return (
      <p className="score-entry-form-state" role="status">
        <Spinner size="sm" /> 正在加载体测项目…
      </p>
    );
  }
  if (itemsQuery.isError) {
    return (
      <div className="score-entry-form-state" role="alert">
        <span>体测项目加载失败。</span>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => void itemsQuery.refetch()}
        >
          重试
        </Button>
      </div>
    );
  }

  return (
    <div className="score-entry-form">
      <p className="score-entry-form-student">录入对象：{studentLabel}</p>
      <div className="score-entry-form-field">
        <Label>体测项目</Label>
        <Select
          aria-label="体测项目"
          value={sportItemCode || null}
          onChange={(value) =>
            setSportItemCode(value == null ? "" : String(value))
          }
          placeholder="请选择体测项目"
        >
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {items.map((item) => (
                <ListBox.Item
                  key={item.sportItemCode}
                  id={item.sportItemCode}
                  textValue={`${item.sportItemName}（${item.unit}）`}
                >
                  {item.sportItemName}（{item.unit}）
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
        {items.length === 0 ? (
          <p className="score-entry-form-hint">
            本校尚未启用体测项目，请先在后台维护。
          </p>
        ) : null}
      </div>
      <TextField isInvalid={rawValueText !== "" && !rawValid}>
        <Label>原始成绩</Label>
        <Input
          inputMode="decimal"
          placeholder="如 120"
          value={rawValueText}
          onChange={(event) => setRawValueText(event.target.value)}
        />
      </TextField>
      <div
        className="score-entry-form-segments"
        role="radiogroup"
        aria-label="发布状态"
      >
        <Button
          variant={!published ? "primary" : "outline"}
          aria-pressed={!published}
          className="score-entry-form-segment"
          onPress={() => setPublished(false)}
        >
          先不发布
        </Button>
        <Button
          variant={published ? "primary" : "outline"}
          aria-pressed={published}
          className="score-entry-form-segment"
          onPress={() => setPublished(true)}
        >
          立即发布
        </Button>
      </div>
      {error ? (
        <p className="score-entry-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {done ? (
        <p className="score-entry-form-done" role="status">
          {done}
        </p>
      ) : null}
      <Button
        className="score-entry-form-submit"
        isDisabled={!canSubmit}
        onPress={submit}
      >
        {create.isPending ? "录入中…" : "录入成绩"}
      </Button>
    </div>
  );
}
