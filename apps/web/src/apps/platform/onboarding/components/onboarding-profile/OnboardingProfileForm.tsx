import type {
  OnboardingDraft,
  OnboardingStep,
  OnboardingProfile as Profile,
} from "@smart-sport/contracts";
import { SchemaForm } from "../../../../../shared/components/schema-form/SchemaForm";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { profileFormSchema } from "../../onboarding-state";
import { OnboardingProfile } from "./OnboardingProfile";
export function OnboardingProfileForm({
  draft,
  formId,
  disabled,
  onSave,
  onReload,
  onPendingChange,
}: {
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
  return (
    <SchemaForm
      id={formId}
      schema={profileFormSchema}
      version={draft.version}
      scopeKey={`${draft.id}:profile:${draft.version}`}
      initialValues={
        draft.profile ?? { stages: [], stageYears: {}, nature: "公办" }
      }
      disabled={disabled}
      submitLabel="保存并下一步"
      onPendingChange={onPendingChange}
      onReload={async () => {
        const latest = await onReload();
        return {
          values: latest.profile ?? {
            stages: [],
            stageYears: {},
            nature: "公办" as const,
          },
          version: latest.version,
        };
      }}
      onSubmit={async ({ version, ...data }, context) =>
        onSave({ step: 2, version, data }, context)
      }
      fields={[
        {
          name: "nature",
          label: "办学性质",
          type: "select",
          options: [
            { value: "公办", label: "公办" },
            { value: "民办", label: "民办" },
          ],
        },
      ]}
      rule="学段可以多选；只保存档案配置，本步不自动创建班级或学生。"
    >
      {({ values, disabled, setValue }) => (
        <OnboardingProfile
          value={{
            stages: values.stages as Profile["stages"],
            stageYears: values.stageYears as Profile["stageYears"],
          }}
          disabled={disabled}
          onChange={(next) => {
            setValue("stages", next.stages);
            setValue("stageYears", next.stageYears);
          }}
        />
      )}
    </SchemaForm>
  );
}
