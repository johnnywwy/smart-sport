import {
  type College,
  createCollegeSchema,
  deleteCollegeResourceSchema,
  updateCollegeSchema,
} from "@smart-sport/contracts";
import { type ReactNode, useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { CollegeTarget } from "../../college-state";
import type { useCollegeMutations } from "../../hooks/use-college-mutations";
import "./CollegeForm.css";
export function CollegeForm({
  scopeKey,
  target,
  row,
  disabled,
  onClose,
  mutations,
  onReload,
  onDeleted,
  notice,
}: {
  notice?: ReactNode;
  scopeKey: string;
  target: CollegeTarget;
  row?: College;
  disabled: boolean;
  onClose: () => void;
  mutations: ReturnType<typeof useCollegeMutations>;
  onReload: () => Promise<College>;
  onDeleted: (id: string) => void;
}) {
  const [loaded, setLoaded] = useState(row);
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "college-form",
    beforeForm: notice,
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
    disabled,
  };
  const fields = [
    {
      name: "name",
      label: "学院名称",
      placeholder: "请输入学院名称",
      validationMessage: "请填写学院名称，最多 100 字",
    },
    {
      name: "sort",
      label: "排序",
      type: "number" as const,
      description: "数值较小的学院排在前面。",
      validationMessage: "请填写有效的整数排序值",
    },
  ];
  if (target.mode === "create")
    return (
      <FormDialog
        {...common}
        title="新增学院"
        schema={createCollegeSchema}
        fields={fields}
        initialValues={{ name: "", sort: 0 }}
        submitLabel="保存"
        onSubmit={mutations.createCollege}
      />
    );
  if (!row || !loaded) return null;
  const versioned = {
    ...common,
    version: row.version,
    disabled:
      disabled ||
      !row.allowedActions.includes(target.mode) ||
      !loaded.allowedActions.includes(target.mode),
  };
  if (target.mode === "delete")
    return (
      <FormDialog
        {...versioned}
        title={`删除学院 · ${loaded.name}`}
        description="请确认要删除的学院"
        schema={deleteCollegeResourceSchema}
        fields={[]}
        initialValues={{}}
        submitLabel="确认删除"
        rule="学院下仍有专业时不能删除。删除后将从列表移除。"
        onSubmit={async (values, context) => {
          await mutations.remove("college", row.id, values.version, context);
          if (!context.signal.aborted) onDeleted(row.id);
        }}
        onReload={async () => {
          const next = await onReload();
          setLoaded(next);
          return { values: {}, version: next.version };
        }}
      />
    );
  return (
    <FormDialog
      {...versioned}
      title={`编辑学院 · ${loaded.name}`}
      schema={updateCollegeSchema}
      fields={fields}
      initialValues={{ name: row.name, sort: row.sort }}
      submitLabel="保存"
      onSubmit={(values, context) =>
        mutations.updateCollege(row.id, values, context)
      }
      onReload={async () => {
        const next = await onReload();
        setLoaded(next);
        return {
          values: { name: next.name, sort: next.sort },
          version: next.version,
        };
      }}
    />
  );
}
