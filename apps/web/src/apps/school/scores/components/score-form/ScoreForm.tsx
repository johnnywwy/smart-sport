import type { ScoreItem, ScoreRecordListItem } from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { ScoreScope } from "../../hooks/score-requests";
import type { useScoreMutations } from "../../hooks/use-score-mutations";
import type { ScoreTarget } from "../../score-state";
import { ScoreStudentPicker } from "../score-student-picker/ScoreStudentPicker";
import "./ScoreForm.css";

/**
 * 后台成绩录入/编辑/发布（T-225）：录入只填原始值与是否发布，
 * 得分等级由服务端按标准算；已发布记录改原始值会被服务端拒绝（20604）。
 */
export function ScoreForm({
  scopeKey,
  scope,
  target,
  items,
  row,
  disabled,
  onClose,
  mutations,
  onReload,
}: {
  scopeKey: string;
  scope: ScoreScope;
  target: Exclude<ScoreTarget, { mode: "create-standard" }>;
  items: readonly ScoreItem[];
  row?: ScoreRecordListItem;
  disabled: boolean;
  onClose: () => void;
  mutations: ReturnType<typeof useScoreMutations>;
  onReload: () => Promise<ScoreRecordListItem>;
}) {
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "score-form",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
    disabled,
  };
  const itemOptions = items.map((item) => ({
    value: item.sportItemCode,
    label: `${item.sportItemName}（${item.unit}）`,
  }));

  if (target.mode === "create-record") {
    return (
      <FormDialog
        {...common}
        title="录入成绩"
        schema={scoreRecordCreateFormSchema()}
        fields={[
          {
            name: "studentId",
            label: "学生（只显示本人任教班级学生）",
            type: "custom" as const,
            required: true,
            fullWidth: true,
            validationMessage: "请选择要录入成绩的学生",
            render: ({
              value,
              disabled: fieldDisabled,
              invalid,
              errorId,
              onChange,
            }) => (
              <ScoreStudentPicker
                scope={scope}
                value={value}
                disabled={fieldDisabled}
                invalid={invalid}
                errorId={errorId}
                onChange={onChange}
              />
            ),
          },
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
            name: "rawValue",
            label: "原始成绩",
            type: "number" as const,
            required: true,
            validationMessage: "请输入非负原始成绩",
          },
          {
            name: "published",
            label: "录入后立即发布",
            type: "checkbox" as const,
          },
        ]}
        initialValues={{
          sportItemCode: "",
          rawValue: 0,
          published: false,
        }}
        submitLabel="录入成绩"
        rule="只能录入本人任教班级学生；同学生同项目同学年只能有一条成绩，重复录入会被服务端拒绝。"
        onSubmit={async (values, context) => {
          await mutations.createRecord(
            {
              studentId: values.studentId,
              academicYearId: scope.period.academicYearId,
              semesterId: scope.period.semesterId,
              sportItemCode: values.sportItemCode,
              rawValue: values.rawValue,
              published: values.published ?? false,
            },
            context,
          );
        }}
      />
    );
  }

  if (!row) return null;

  if (target.mode === "publish") {
    const nextPublished = !row.published;
    return (
      <FormDialog
        {...common}
        title={`${nextPublished ? "发布" : "撤回发布"} · ${row.studentName} ${row.sportItemName}`}
        version={row.version}
        schema={scorePublishFormSchema()}
        fields={[]}
        initialValues={{}}
        submitLabel={nextPublished ? "确认发布" : "确认撤回"}
        rule={
          nextPublished
            ? "发布后学生与家长即可看到该成绩。"
            : "撤回后学生与家长将不可见该成绩，教师仍可查看草稿。"
        }
        onSubmit={async (_values, context) => {
          await mutations.publish(
            row.id,
            {
              version: row.version,
              published: nextPublished,
            },
            context,
          );
        }}
        onReload={async () => {
          const next = await onReload();
          return { values: {}, version: next.version };
        }}
      />
    );
  }

  return (
    <FormDialog
      {...common}
      title={`编辑成绩 · ${row.studentName} ${row.sportItemName}`}
      version={row.version}
      schema={scoreRecordUpdateFormSchema()}
      fields={[
        {
          name: "rawValue",
          label: "原始成绩",
          type: "number" as const,
          description: row.published
            ? "该成绩已发布，改原始成绩会被服务端拒绝，请先撤回。"
            : "修改后得分与等级按当前评分标准重算。",
          validationMessage: "请输入非负原始成绩",
        },
      ]}
      initialValues={{ rawValue: row.rawValue }}
      submitLabel="保存"
      onSubmit={async (values, context) => {
        await mutations.updateRecord(
          row.id,
          { version: row.version, rawValue: values.rawValue },
          context,
        );
      }}
      onReload={async () => {
        const next = await onReload();
        return { values: { rawValue: next.rawValue }, version: next.version };
      }}
    />
  );
}

function scoreRecordCreateFormSchema() {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      return {
        success: true as const,
        data: {
          studentId:
            typeof values.studentId === "string" ? values.studentId : "",
          sportItemCode:
            typeof values.sportItemCode === "string"
              ? values.sportItemCode
              : "",
          rawValue:
            typeof values.rawValue === "number" ? values.rawValue : Number.NaN,
          published: values.published === true,
        },
      };
    },
  };
}

function scoreRecordUpdateFormSchema() {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      return {
        success: true as const,
        data: {
          rawValue:
            typeof values.rawValue === "number" ? values.rawValue : Number.NaN,
        },
      };
    },
  };
}

function scorePublishFormSchema() {
  return {
    safeParse(_input: unknown) {
      return { success: true as const, data: {} };
    },
  };
}
