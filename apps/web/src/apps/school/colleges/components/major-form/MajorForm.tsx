import {
  type College,
  deleteCollegeResourceSchema,
  type Major,
} from "@smart-sport/contracts";
import { type ReactNode, useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import { type CollegeTarget, majorFormSchema } from "../../college-state";
import type { useCollegeMutations } from "../../hooks/use-college-mutations";
import "./MajorForm.css";
export function MajorForm({
  scopeKey,
  target,
  row,
  college,
  disabled,
  onClose,
  mutations,
  onReload,
  notice,
}: {
  notice?: ReactNode;
  scopeKey: string;
  target: CollegeTarget;
  row?: Major;
  college: College;
  disabled: boolean;
  onClose: () => void;
  mutations: ReturnType<typeof useCollegeMutations>;
  onReload: () => Promise<Major>;
}) {
  const [loaded, setLoaded] = useState(row);
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "major-form",
    beforeForm: notice,
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
    disabled,
  };
  const fields = [
    {
      name: "name",
      label: "专业名称",
      placeholder: "请输入专业名称",
      validationMessage: "请填写专业名称，最多 100 字",
    },
  ];
  const affiliation = (
    <p className="major-affiliation">
      所属学院：<strong>{loaded?.collegeName ?? college.name}</strong>
    </p>
  );
  if (target.mode === "create")
    return (
      <FormDialog
        {...common}
        title="新增专业"
        schema={majorFormSchema(college.id, false)}
        fields={fields}
        initialValues={{ name: "" }}
        beforeFields={affiliation}
        submitLabel="保存"
        onSubmit={mutations.createMajor}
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
        title={`删除专业 · ${loaded.name}`}
        description="请确认要删除的专业"
        schema={deleteCollegeResourceSchema}
        fields={[]}
        initialValues={{}}
        submitLabel="确认删除"
        beforeFields={affiliation}
        rule="专业下仍有行政班时不能删除。删除后将从列表移除。"
        onSubmit={(values, context) =>
          mutations.remove("major", row.id, values.version, context)
        }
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
      title={`编辑专业 · ${loaded.name}`}
      schema={majorFormSchema(loaded.collegeId, true)}
      fields={fields}
      beforeFields={affiliation}
      initialValues={{ name: row.name }}
      submitLabel="保存"
      rule="当前页面编辑专业名称，所属学院保持不变。"
      onSubmit={(values, context) =>
        mutations.updateMajor(row.id, values, context)
      }
      onReload={async () => {
        const next = await onReload();
        setLoaded(next);
        return { values: { name: next.name }, version: next.version };
      }}
    />
  );
}
