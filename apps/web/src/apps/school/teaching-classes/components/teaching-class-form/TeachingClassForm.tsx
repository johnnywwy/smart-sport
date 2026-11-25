import {
  deleteTeachingClassSchema,
  type TeachingClass,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import {
  type TeachingClassScope,
  teachingClassOptions,
} from "../../hooks/teaching-class-requests";
import type { useTeachingClassMutations } from "../../hooks/use-teaching-class-mutations";
import {
  type TeachingClassTarget,
  teachingClassFormSchema,
  teachingClassStatusOptions,
} from "../../teaching-class-state";
import "./TeachingClassForm.css";

export function TeachingClassForm({
  scope,
  scopeKey,
  target,
  mutations,
  onClose,
}: {
  scope: TeachingClassScope;
  scopeKey: string;
  target: TeachingClassTarget;
  mutations: ReturnType<typeof useTeachingClassMutations>;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [loaded, setLoaded] = useState<TeachingClass | undefined>(
    target.mode === "create" ? undefined : target.row,
  );
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "teaching-class-form",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };
  const fields = [
    {
      name: "name",
      label: "教学班名称",
      required: true,
      placeholder: "请输入教学班名称",
      validationMessage: "请填写教学班名称，最多 64 字",
    },
    {
      name: "sportItemCode",
      label: "运动项目代码",
      placeholder: "可选，例如 basketball",
      validationMessage: "运动项目代码最多 64 字",
    },
    {
      name: "status",
      label: "状态",
      type: "select" as const,
      options: teachingClassStatusOptions,
    },
  ];
  if (target.mode === "create") {
    return (
      <FormDialog
        {...common}
        title="新增教学班"
        schema={teachingClassFormSchema(false)}
        fields={fields}
        initialValues={{ name: "", sportItemCode: "", status: 1 }}
        submitLabel="保存"
        onSubmit={async (values, context) => {
          await mutations.create(values, context);
        }}
      />
    );
  }
  const row = loaded ?? target.row;
  const reloadLatest = async () => {
    const next = await client.fetchQuery(teachingClassOptions(scope, row.id));
    setLoaded(next);
    return next;
  };
  if (target.mode === "delete") {
    return (
      <FormDialog
        {...common}
        title={`删除教学班 · ${row.name}`}
        description="请确认要删除的教学班"
        schema={deleteTeachingClassSchema}
        fields={[]}
        initialValues={{}}
        version={row.version}
        disabled={!row.allowedActions.includes("delete")}
        submitLabel="确认删除"
        rule="教学班下仍有在读学生时不能删除。删除后将从列表移除。"
        onSubmit={async (values, context) => {
          await mutations.remove(row.id, values, context);
        }}
        onReload={async () => {
          const next = await reloadLatest();
          return { values: {}, version: next.version };
        }}
      />
    );
  }
  return (
    <FormDialog
      {...common}
      title={`编辑教学班 · ${row.name}`}
      schema={teachingClassFormSchema(true)}
      fields={fields}
      initialValues={{
        name: row.name,
        sportItemCode: row.sportItemCode ?? "",
        status: row.status,
      }}
      version={row.version}
      disabled={!row.allowedActions.includes("update")}
      submitLabel="保存"
      onSubmit={async (values, context) => {
        await mutations.update(row.id, values, context);
      }}
      onReload={async () => {
        const next = await reloadLatest();
        return {
          values: {
            name: next.name,
            sportItemCode: next.sportItemCode ?? "",
            status: next.status,
          },
          version: next.version,
        };
      }}
    />
  );
}
