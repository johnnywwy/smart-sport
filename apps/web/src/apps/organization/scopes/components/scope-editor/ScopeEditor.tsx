import type { SetIdentityScopes } from "@smart-sport/contracts";
import type { ReactNode } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { ScopePicker } from "../../../../../shared/components/scope-picker/ScopePicker";
import type { ScopeCandidates } from "../../../../../shared/components/scope-picker/types";
import type { ScopeDetails } from "../../hooks/use-scope-details";
import { scopeFormSchema, scopeSelections } from "../../scope-state";
import "./ScopeEditor.css";
export function ScopeEditor({
  targetName,
  details,
  candidates,
  onSave,
  onReload,
  onClose,
  renderPreview,
}: {
  targetName: string;
  details: ScopeDetails;
  candidates: ScopeCandidates;
  onSave: (
    input: SetIdentityScopes,
    context: FormSubmissionContext,
  ) => Promise<void>;
  onReload: () => Promise<ScopeDetails>;
  onClose: () => void;
  renderPreview: (value: ReturnType<typeof scopeSelections>) => ReactNode;
}) {
  const local = details.allowedTypes.includes("grade");
  const colleges = details.allowedTypes.includes("college");
  return (
    <FormDialog
      isOpen
      dialogClassName="scope-editor-dialog"
      title={`编辑负责范围 · ${targetName}`}
      description={
        local
          ? colleges
            ? "按本校学制选择年级，也可选择本校学院。"
            : "按本校实际学制选择负责的年级。"
          : "可选择区域或学校；区域会包含其下级启用学校。"
      }
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      schema={scopeFormSchema}
      version={details.version}
      scopeKey={
        "departmentId" in details ? details.departmentId : details.identityId
      }
      initialValues={{ scopes: details.scopes }}
      fields={[
        {
          name: "scopes",
          label: local
            ? colleges
              ? "负责的年级与学院"
              : "负责的年级"
            : "负责的区域与学校",
          type: "custom",
          required: false,
          render: ({ value, disabled, onChange }) => (
            <ScopePicker
              value={scopeSelections(value)}
              candidates={candidates}
              disabled={disabled}
              onChange={onChange}
            />
          ),
        },
      ]}
      submitLabel="保存"
      onSubmit={onSave}
      onReload={async () => {
        const fresh = await onReload();
        return { values: { scopes: fresh.scopes }, version: fresh.version };
      }}
    >
      {({ values }) =>
        local ? (
          <p className="scope-picker-hint">
            校内班级与学生的可见数量及计算过程尚未接入。保存后，范围将用于校内数据过滤。
          </p>
        ) : (
          renderPreview(scopeSelections(values.scopes))
        )
      }
    </FormDialog>
  );
}
