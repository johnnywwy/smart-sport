import {
  type AdministrativeClass,
  deleteClassSchema,
  type UpdateClass,
} from "@smart-sport/contracts";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { classEditSchema, classEditValues } from "../../class-state";
export function ClassDialog({
  scopeKey,
  row,
  mode,
  onClose,
  onSave,
  onDelete,
  onReload,
}: {
  scopeKey: string;
  row: AdministrativeClass;
  mode: "update" | "delete";
  onClose: () => void;
  onSave: (
    values: UpdateClass,
    context: FormSubmissionContext,
  ) => Promise<void>;
  onDelete: (version: number, context: FormSubmissionContext) => Promise<void>;
  onReload: () => Promise<AdministrativeClass>;
}) {
  const [loaded, setLoaded] = useState(row);
  const common = {
    isOpen: true,
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
    version: row.version,
    scopeKey,
    disabled:
      !loaded.allowedActions.includes(mode) ||
      !row.allowedActions.includes(mode),
  };
  if (mode === "delete")
    return (
      <FormDialog
        {...common}
        title={`删除班级 · ${loaded.displayName}`}
        description="请确认要删除的班级"
        schema={deleteClassSchema}
        fields={[]}
        initialValues={{}}
        submitLabel="确认删除"
        rule="删除后班级将从列表移除；班级下仍有在读学生时不能删除。"
        onSubmit={(values, context) => onDelete(values.version, context)}
        onReload={async () => {
          const current = await onReload();
          setLoaded(current);
          return { values: {}, version: current.version };
        }}
      />
    );
  return (
    <FormDialog
      {...common}
      title={`编辑班级 · ${loaded.displayName}`}
      schema={classEditSchema(loaded)}
      initialValues={classEditValues(row)}
      fields={[
        {
          name: "name",
          label: "班级名称",
          placeholder: "留空则按年级和班号自动显示",
          description: "最多 100 字，留空恢复默认名称。",
          validationMessage: "班级名称最多 100 字",
        },
        {
          name: "gradeName",
          label: "年级",
          readOnly: true,
          readOnlyReason: "随所选学年计算，不能在此修改",
        },
        {
          name: "entryYear",
          label: "入学年份",
          type: "number",
          readOnly: true,
        },
      ]}
      submitLabel="保存"
      rule="班主任和体育教师由任课安排维护，当前尚未开放调整。"
      onSubmit={onSave}
      onReload={async () => {
        const current = await onReload();
        setLoaded(current);
        return { values: classEditValues(current), version: current.version };
      }}
    />
  );
}
