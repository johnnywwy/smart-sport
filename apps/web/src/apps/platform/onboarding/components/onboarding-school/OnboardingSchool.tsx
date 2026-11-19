import type { OnboardingDraft, OnboardingStep } from "@smart-sport/contracts";
import { useState } from "react";
import { RegionPicker } from "../../../../../shared/components/region-picker/RegionPicker";
import { SchemaForm } from "../../../../../shared/components/schema-form/SchemaForm";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { useRegionTree } from "../../../../../shared/hooks/use-region-tree";
import { schoolFormSchema } from "../../onboarding-state";
export function OnboardingSchool({
  identityId,
  draft,
  formId,
  disabled,
  onSave,
  onReload,
  onPendingChange,
}: {
  identityId: string;
  draft: OnboardingDraft;
  formId: string;
  disabled: boolean;
  onSave: (
    input: OnboardingStep,
    context: FormSubmissionContext,
  ) => Promise<void>;
  onPendingChange: (pending: boolean) => void;
  onReload: () => Promise<OnboardingDraft>;
}) {
  const [expanded, setExpanded] = useState<string[]>(
    draft.school?.regionCode
      ? [
          `${draft.school.regionCode.slice(0, 2)}0000`,
          `${draft.school.regionCode.slice(0, 4)}00`,
        ]
      : [],
  );
  const regions = useRegionTree(identityId, expanded);
  return (
    <SchemaForm
      id={formId}
      schema={schoolFormSchema}
      version={draft.version}
      scopeKey={`${draft.id}:school:${draft.version}`}
      initialValues={{ ...draft.school }}
      columns={2}
      disabled={disabled}
      submitLabel="保存并下一步"
      onPendingChange={onPendingChange}
      onReload={async () => {
        const latest = await onReload();
        return { values: { ...latest.school }, version: latest.version };
      }}
      onSubmit={async ({ version, ...data }, context) =>
        onSave({ step: 1, version, data }, context)
      }
      fields={[
        { name: "name", label: "学校名称", placeholder: "请输入学校全称" },
        {
          name: "regionCode",
          label: "所在地区",
          type: "custom",
          render: (state) => (
            <RegionPicker
              value={typeof state.value === "string" ? state.value : null}
              {...regions}
              expandedCodes={expanded}
              onExpandedChange={setExpanded}
              onChange={state.onChange}
              onRetry={regions.retry}
              disabled={state.disabled}
              invalid={state.invalid}
              errorId={state.errorId}
            />
          ),
        },
        {
          name: "schoolCode",
          label: "学校标识码",
          placeholder: "请输入10位学校标识码",
          description: "填写教育主管部门核发的学校标识码，用于查重。",
        },
      ]}
      rule="保存时校验学校标识码及行政区划；学校组织与服务将在提交后创建。"
    />
  );
}
