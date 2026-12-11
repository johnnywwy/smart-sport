import { Button, Input, TextField } from "@heroui/react";
import type { ScoreItem } from "@smart-sport/contracts";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { useScoreMutations } from "../../hooks/use-score-mutations";
import { parseSegments, type StandardSegmentDraft } from "../../score-state";
import "./ScoreStandardForm.css";

let segmentSeq = 2;
function nextSegmentKey() {
  segmentSeq += 1;
  return segmentSeq;
}

/**
 * 新建评分标准（T-225）：按项目+性别+年级段维护原始区间到得分的映射；
 * 区间行由本组件收集后统一交给契约校验，校验不通过原样保留在弹窗内。
 */
export function ScoreStandardForm({
  scopeKey,
  items,
  disabled,
  onClose,
  mutations,
}: {
  scopeKey: string;
  items: readonly ScoreItem[];
  disabled: boolean;
  onClose: () => void;
  mutations: ReturnType<typeof useScoreMutations>;
}) {
  const [segments, setSegments] = useState<
    Array<StandardSegmentDraft & { key: number }>
  >([{ key: 1, minRaw: "0", maxRaw: "", score: "60" }]);
  const itemOptions = items.map((item) => ({
    value: item.sportItemCode,
    label: `${item.sportItemName}（${item.unit}）`,
  }));
  const setSegment = (
    index: number,
    field: keyof StandardSegmentDraft,
    value: string,
  ) => {
    setSegments((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  };
  return (
    <FormDialog
      isOpen
      scopeKey={scopeKey}
      dialogClassName="score-standard-form"
      onOpenChange={(open: boolean) => {
        if (!open) onClose();
      }}
      disabled={disabled}
      title="新建评分标准"
      schema={scoreStandardFormSchema()}
      fields={[
        {
          name: "sportItemCode",
          label: "体测项目",
          type: "select" as const,
          required: true,
          options: itemOptions,
          placeholder: "请选择体测项目",
          validationMessage: "请选择体测项目",
        },
        {
          name: "gender",
          label: "性别",
          type: "select" as const,
          required: true,
          options: [
            { value: 0, label: "不分性别" },
            { value: 1, label: "男" },
            { value: 2, label: "女" },
          ],
          validationMessage: "请选择性别",
        },
        {
          name: "stageLabel",
          label: "适用年级段",
          required: true,
          placeholder: "如 小学三至六年级",
          validationMessage: "请填写适用年级段",
        },
        {
          name: "segments",
          label: "评分区间（下限/上限可留空表示无界）",
          type: "custom" as const,
          required: true,
          fullWidth: true,
          validationMessage: "请至少维护一行完整区间（下限、上限、得分）",
          render: ({ disabled: fieldDisabled, invalid, errorId }) => (
            <div className="score-standard-segments">
              {segments.map((segment, index) => (
                <div key={segment.key} className="score-standard-segments-row">
                  <TextField
                    aria-label={`第${index + 1}行下限`}
                    className="score-standard-segments-field"
                    isDisabled={fieldDisabled}
                    value={segment.minRaw}
                    onChange={(next) => setSegment(index, "minRaw", next)}
                  >
                    <Input placeholder="下限" />
                  </TextField>
                  <TextField
                    aria-label={`第${index + 1}行上限`}
                    className="score-standard-segments-field"
                    isDisabled={fieldDisabled}
                    value={segment.maxRaw}
                    onChange={(next) => setSegment(index, "maxRaw", next)}
                  >
                    <Input placeholder="上限（可空）" />
                  </TextField>
                  <TextField
                    aria-label={`第${index + 1}行得分`}
                    className="score-standard-segments-field"
                    isDisabled={fieldDisabled}
                    value={segment.score}
                    onChange={(next) => setSegment(index, "score", next)}
                  >
                    <Input placeholder="得分 0-100" inputMode="numeric" />
                  </TextField>
                  <Button
                    size="sm"
                    variant="ghost"
                    isDisabled={fieldDisabled || segments.length <= 1}
                    onPress={() =>
                      setSegments((prev) => prev.filter((_, i) => i !== index))
                    }
                  >
                    删除行
                  </Button>
                </div>
              ))}
              <Button
                size="sm"
                variant="secondary"
                isDisabled={fieldDisabled}
                onPress={() =>
                  setSegments((prev) => [
                    ...prev,
                    {
                      key: nextSegmentKey(),
                      minRaw: "",
                      maxRaw: "",
                      score: "",
                    },
                  ])
                }
              >
                新增区间行
              </Button>
              {invalid ? (
                <p
                  id={errorId}
                  className="score-standard-segments-error"
                  role="alert"
                >
                  请检查评分区间：每行下限/上限为数字时须上限大于下限，得分须为
                  0-100 整数。
                </p>
              ) : null}
            </div>
          ),
        },
      ]}
      initialValues={{ sportItemCode: "", gender: 0, stageLabel: "" }}
      submitLabel="保存标准"
      rule="同项目+性别+年级段只能有一套标准；保存标准不会自动改写历史成绩得分。"
      onSubmit={async (values, context) => {
        await mutations.createStandard(
          {
            sportItemCode: values.sportItemCode,
            gender: values.gender as 0 | 1 | 2,
            stageLabel: values.stageLabel,
            segments: parseSegments(segments),
          },
          context,
        );
      }}
    />
  );
}

function scoreStandardFormSchema() {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      const rawSegments = values.segments;
      const segments = Array.isArray(rawSegments) ? rawSegments : [];
      const sportItemCode =
        typeof values.sportItemCode === "string" ? values.sportItemCode : "";
      const gender =
        values.gender === 1 || values.gender === 2 ? values.gender : 0;
      const stageLabel =
        typeof values.stageLabel === "string" ? values.stageLabel : "";
      const issues: Array<{ path: readonly PropertyKey[]; message: string }> =
        [];
      if (!sportItemCode)
        issues.push({ path: ["sportItemCode"], message: "请选择体测项目" });
      if (!stageLabel.trim())
        issues.push({ path: ["stageLabel"], message: "请填写适用年级段" });
      if (segments.length === 0)
        issues.push({ path: ["segments"], message: "请至少维护一行评分区间" });
      for (const [index, segment] of segments.entries()) {
        const row = segment as {
          minRaw: unknown;
          maxRaw: unknown;
          score: unknown;
        };
        const minOk =
          row.minRaw === null ||
          (typeof row.minRaw === "number" && Number.isFinite(row.minRaw));
        const maxOk =
          row.maxRaw === null ||
          (typeof row.maxRaw === "number" && Number.isFinite(row.maxRaw));
        const scoreOk =
          typeof row.score === "number" &&
          Number.isInteger(row.score) &&
          row.score >= 0 &&
          row.score <= 100;
        const rangeOk =
          typeof row.minRaw === "number" && typeof row.maxRaw === "number"
            ? row.maxRaw > row.minRaw
            : true;
        if (!minOk || !maxOk || !scoreOk || !rangeOk)
          issues.push({
            path: ["segments"],
            message: `第${index + 1}行区间不合法`,
          });
      }
      if (issues.length) return { success: false as const, error: { issues } };
      return {
        success: true as const,
        data: {
          sportItemCode,
          gender: gender as 0 | 1 | 2,
          stageLabel,
          segments,
        },
      };
    },
  };
}
