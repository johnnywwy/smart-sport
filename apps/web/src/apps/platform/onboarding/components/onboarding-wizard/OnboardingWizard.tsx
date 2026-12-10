import { Button } from "@heroui/react";
import type {
  OnboardingAdministrator as AdministratorInput,
  OnboardingDraft,
  OnboardingOptions,
  OnboardingStep,
  onboardingAdministratorResultSchema,
} from "@smart-sport/contracts";
import { useEffect, useId, useState } from "react";
import { createFormSubmission } from "../../../../../shared/components/schema-form/form-submission";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { StepFlow } from "../../../../../shared/components/step-flow/StepFlow";
import { onboardingEditable, onboardingSteps } from "../../onboarding-state";
import { OnboardingAdministrator } from "../onboarding-administrator/OnboardingAdministrator";
import { OnboardingCredentials } from "../onboarding-credentials/OnboardingCredentials";
import { OnboardingImport } from "../onboarding-import/OnboardingImport";
import { OnboardingProfileForm } from "../onboarding-profile/OnboardingProfileForm";
import { OnboardingProgress } from "../onboarding-progress/OnboardingProgress";
import { OnboardingSchool } from "../onboarding-school/OnboardingSchool";
import { OnboardingService } from "../onboarding-service/OnboardingService";
import "./OnboardingWizard.css";
export function OnboardingWizard({
  identityId,
  draft,
  options,
  onSave,
  onAdministrator,
  onProvision,
  onComplete,
  onBack,
  onReload,
}: {
  identityId: string;
  draft: OnboardingDraft;
  options: OnboardingOptions;
  onSave: (
    input: OnboardingStep,
    context: FormSubmissionContext,
  ) => Promise<void>;
  onAdministrator: (
    input: AdministratorInput,
    context: FormSubmissionContext,
  ) => Promise<ReturnType<typeof onboardingAdministratorResultSchema.parse>>;
  onProvision: (
    retry: boolean,
    context: FormSubmissionContext,
  ) => Promise<void>;
  onComplete: (context: FormSubmissionContext) => Promise<void>;
  onBack: () => void;
  onReload: () => Promise<OnboardingDraft>;
}) {
  const [selectedStep, setStep] = useState(draft.step);
  useEffect(() => setStep(draft.step), [draft.step]);
  const step = draft.status === "draft" ? selectedStep : draft.step;
  const [busy, setBusy] = useState(false);
  const [provisionSubmission] = useState(createFormSubmission);
  const [completionSubmission] = useState(createFormSubmission);
  useEffect(() => {
    provisionSubmission.reset();
    return () => provisionSubmission.dispose();
  }, [provisionSubmission]);
  useEffect(() => {
    completionSubmission.reset();
    return () => completionSubmission.dispose();
  }, [completionSubmission]);
  const [error, setError] = useState("");
  const [credentials, setCredentials] = useState<ReturnType<
    typeof onboardingAdministratorResultSchema.parse
  > | null>(null);
  const formId = useId();
  const editable = onboardingEditable(draft, step, options);
  async function save(input: OnboardingStep, context: FormSubmissionContext) {
    try {
      await onSave(input, context);
      const nextStep = input.step + 1;
      setStep(nextStep);
      if (context.intent === "exit") onBack();
    } finally {
      // 保存会按新版本重建表单，旧表单卸载后无法再回报 pending=false。
      setBusy(false);
    }
  }
  async function provision(retry: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await provisionSubmission.run(
        { id: draft.id, version: draft.version, retry },
        async (_, context) => onProvision(retry, context),
      );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "提交失败，请稍后重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  async function complete() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await completionSubmission.run(
        { id: draft.id, version: draft.version },
        async (_, context) => onComplete(context),
      );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "结束开通失败，请稍后重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="onboarding-wizard">
      <header className="onboarding-wizard-header">
        <div>
          <h1>开通学校</h1>
          <p>分步填写，保存后可从开通记录继续。</p>
        </div>
        {editable && step <= 3 ? (
          <Button
            type="submit"
            form={formId}
            name="intent"
            value="exit"
            variant="secondary"
            isDisabled={busy}
          >
            保存草稿并返回
          </Button>
        ) : (
          <Button
            variant="secondary"
            isDisabled={busy || !!credentials}
            onPress={onBack}
          >
            返回开通记录
          </Button>
        )}
      </header>
      <StepFlow steps={onboardingSteps} current={step}>
        <div className="onboarding-wizard-body">
          {draft.status === "review" && (
            <p className="onboarding-wizard-readonly">
              合同申请已提交并等待平台审核，当前资料不可修改。审核通过后将自动进入学校库开通；如被驳回，可在此修改后重新提交。
            </p>
          )}
          {draft.error && draft.status === "draft" && draft.step === 3 && (
            <p className="onboarding-wizard-readonly" role="alert">
              上次合同审核驳回原因：{draft.error}
            </p>
          )}
          {step <= 3 && !editable && draft.status !== "review" && (
            <p className="onboarding-wizard-readonly">
              当前身份仅可查看此草稿，不能保存修改。
            </p>
          )}
          {step === 1 && (
            <OnboardingSchool
              identityId={identityId}
              draft={draft}
              formId={formId}
              disabled={!editable}
              onSave={save}
              onReload={onReload}
              onPendingChange={setBusy}
            />
          )}
          {step === 2 && (
            <OnboardingProfileForm
              draft={draft}
              formId={formId}
              disabled={!editable}
              onSave={save}
              onReload={onReload}
              onPendingChange={setBusy}
            />
          )}
          {step === 3 && (
            <OnboardingService
              draft={draft}
              options={options}
              formId={formId}
              disabled={!editable}
              onSave={save}
              onReload={onReload}
              onPendingChange={setBusy}
            />
          )}
          {step === 4 && (
            <OnboardingProgress
              draft={draft}
              busy={busy}
              error={error}
              onSubmit={() => void provision(false)}
              onRetry={() => void provision(true)}
              onBack={onBack}
            />
          )}
          {step === 5 && (
            <OnboardingAdministrator
              draft={draft}
              formId={formId}
              disabled={!editable}
              onReload={onReload}
              onPendingChange={setBusy}
              onSubmit={async (input, context) => {
                try {
                  setCredentials(await onAdministrator(input, context));
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
          {step >= 6 && (
            <OnboardingImport
              draft={draft}
              disabled={!editable}
              busy={busy}
              error={error}
              onBack={onBack}
              onComplete={() => void complete()}
            />
          )}
          {step > 1 && step <= 4 && draft.status === "draft" && (
            <Button
              variant="secondary"
              className="onboarding-wizard-previous"
              onPress={() => setStep(step - 1)}
              isDisabled={busy}
            >
              上一步
            </Button>
          )}
        </div>
      </StepFlow>
      {credentials && (
        <OnboardingCredentials
          result={credentials}
          onClose={() => setCredentials(null)}
        />
      )}
    </section>
  );
}
