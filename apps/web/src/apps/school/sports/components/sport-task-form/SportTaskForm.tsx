import type {
  SportItem,
  SportTaskClassOption,
  SportTaskListItem,
} from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { useSportMutations } from "../../hooks/use-sport-mutations";
import {
  type SportTaskTarget,
  sportTaskCreateSchema,
  sportTaskDeleteSchema,
  sportTaskStatusOptions,
  sportTaskUpdateSchema,
  toShanghaiLocalInput,
} from "../../sport-state";
import { SportClassPicker } from "./SportClassPicker";
import "./SportTaskForm.css";

export function SportTaskForm({
  scopeKey,
  target,
  items,
  classOptions,
  row,
  disabled,
  onClose,
  mutations,
  onReload,
}: {
  scopeKey: string;
  target: Exclude<SportTaskTarget, { mode: "detail" }>;
  items: readonly SportItem[];
  classOptions: readonly SportTaskClassOption[];
  row?: SportTaskListItem;
  disabled: boolean;
  onClose: () => void;
  mutations: ReturnType<typeof useSportMutations>;
  onReload: () => Promise<SportTaskListItem>;
}) {
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "sport-task-form",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
    disabled,
  };
  const itemOptions = items.map((item) => ({
    value: item.code,
    label: `${item.name}（${item.unit}）`,
  }));

  if (target.mode === "create") {
    return (
      <FormDialog
        {...common}
        title="布置运动任务"
        schema={sportTaskCreateSchema()}
        fields={[
          {
            name: "sportItemCode",
            label: "运动项目",
            type: "select" as const,
            required: true,
            options: itemOptions,
            placeholder: "请选择运动项目",
            validationMessage: "请选择运动项目",
          },
          {
            name: "requirementType",
            label: "要求类型",
            type: "select" as const,
            required: true,
            options: [
              { value: "count", label: "按次数" },
              { value: "duration", label: "按秒数" },
            ],
            validationMessage: "请选择要求类型",
          },
          {
            name: "requirementValue",
            label: "要求值",
            type: "number" as const,
            required: true,
            validationMessage: "请输入正整数要求值",
          },
          {
            name: "deadline",
            label: "截止时间（上海时间）",
            type: "text" as const,
            required: true,
            placeholder: "如 2026-12-20T18:00",
            description: "必须晚于当前时间，例如 2026-12-20T18:00。",
            validationMessage: "请填写晚于当前时间的截止时间（上海时间）",
          },
          {
            name: "label",
            label: "展示文案（可选）",
            placeholder: "如 每天100个",
          },
          {
            name: "targets",
            label: "布置班级（只显示本人任教班级）",
            type: "custom" as const,
            required: true,
            fullWidth: true,
            validationMessage: "请至少选择一个班级",
            render: ({
              value,
              disabled: fieldDisabled,
              invalid,
              errorId,
              onChange,
            }) => (
              <SportClassPicker
                options={classOptions}
                value={value}
                disabled={fieldDisabled}
                invalid={invalid}
                errorId={errorId}
                onChange={onChange}
              />
            ),
          },
        ]}
        initialValues={{
          sportItemCode: "",
          requirementType: "count",
          requirementValue: 0,
          deadline: "",
          label: "",
          targets: [],
        }}
        submitLabel="布置任务"
        rule="只能布置本人任教班级；学生多次打卡由服务端累计判定完成。"
        onSubmit={async (values, context) => {
          const targets = (
            Array.isArray(values.targets) ? (values.targets as unknown[]) : []
          ).flatMap((entry) => {
            if (typeof entry === "string") {
              const splitAt = entry.indexOf(":");
              if (splitAt <= 0) return [];
              return [
                {
                  classKind: entry.slice(0, splitAt) as "admin" | "teaching",
                  classId: entry.slice(splitAt + 1),
                },
              ];
            }
            if (
              entry !== null &&
              typeof entry === "object" &&
              "classKind" in entry &&
              "classId" in entry
            ) {
              return [
                entry as { classKind: "admin" | "teaching"; classId: string },
              ];
            }
            return [];
          });
          await mutations.create({ ...values, targets }, context);
        }}
      />
    );
  }

  if (!row) return null;
  const versioned = {
    ...common,
    version: row.version,
    disabled:
      disabled ||
      !row.allowedActions.includes(
        target.mode === "delete" ? "delete" : "update",
      ),
  };

  if (target.mode === "delete") {
    return (
      <FormDialog
        {...versioned}
        title={`删除运动任务 · ${row.sportItemName}`}
        description="请确认要删除的运动任务"
        schema={sportTaskDeleteSchema()}
        fields={[]}
        initialValues={{}}
        submitLabel="确认删除"
        rule="删除后学生端将不再显示该任务，历史记录保留在服务端。"
        onSubmit={async (values, context) => {
          await mutations.remove(row.id, values.version, context);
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
      {...versioned}
      title={`编辑运动任务 · ${row.sportItemName}`}
      schema={sportTaskUpdateSchema()}
      fields={[
        {
          name: "requirementValue",
          label: "要求值",
          type: "number" as const,
          description: "留空表示不修改。",
          validationMessage: "请输入正整数要求值",
        },
        {
          name: "label",
          label: "展示文案",
          placeholder: "留空不修改",
        },
        {
          name: "deadline",
          label: "截止时间（上海时间）",
          type: "text" as const,
          placeholder: "留空不修改，如 2026-12-20T18:00",
          validationMessage: "请填写晚于当前时间的截止时间（上海时间）",
        },
        {
          name: "status",
          label: "状态",
          type: "select" as const,
          options: sportTaskStatusOptions,
          validationMessage: "请选择状态",
        },
      ]}
      initialValues={{
        requirementValue: row.requirementValue,
        label: row.label ?? "",
        deadline: toShanghaiLocalInput(row.deadline),
        status: row.status,
      }}
      submitLabel="保存"
      onSubmit={(values, context) => mutations.update(row.id, values, context)}
      onReload={async () => {
        const next = await onReload();
        return {
          values: {
            requirementValue: next.requirementValue,
            label: next.label ?? "",
            deadline: toShanghaiLocalInput(next.deadline),
            status: next.status,
          },
          version: next.version,
        };
      }}
    />
  );
}
