import { Button, ProgressBar, Spinner } from "@heroui/react";
import type { OnboardingDraft } from "@smart-sport/contracts";
import "./OnboardingProgress.css";
export function OnboardingProgress({
  draft,
  busy,
  error,
  onSubmit,
  onRetry,
  onBack,
}: {
  draft: OnboardingDraft;
  busy: boolean;
  error: string;
  onSubmit: () => void;
  onRetry: () => void;
  onBack: () => void;
}) {
  const queued = draft.status === "queued" || draft.status === "provisioning";
  return (
    <div className="onboarding-progress">
      <div className="onboarding-progress-summary">
        <h2>{draft.school?.name ?? "学校开通"}</h2>
        <p>
          {draft.status === "draft"
            ? "学校资料已保存，确认后创建学校组织、试用服务与独立数据空间。"
            : draft.status === "provision_failed"
              ? "学校库开通失败，已保存的资料无需重新填写。"
              : "后台正在开通学校库，可离开页面，稍后从开通记录继续。"}
        </p>
      </div>
      <div className="onboarding-progress-row">
        <span>建立学校独立数据空间</span>
        <strong>
          {draft.status === "queued"
            ? "等待执行"
            : draft.status === "provisioning"
              ? "正在执行"
              : draft.status === "provision_failed"
                ? "开通失败"
                : "尚未提交"}
        </strong>
      </div>
      {queued && (
        <ProgressBar aria-label="学校库开通进度" value={draft.progress}>
          <div className="onboarding-progress-label">
            <Spinner size="sm" />
            <ProgressBar.Output />
          </div>
          <ProgressBar.Track>
            <ProgressBar.Fill />
          </ProgressBar.Track>
        </ProgressBar>
      )}
      {draft.error && (
        <p className="onboarding-progress-error" role="alert">
          {draft.error}
        </p>
      )}
      {error && (
        <p className="onboarding-progress-error" role="alert">
          {error}
        </p>
      )}
      <div className="onboarding-progress-actions">
        <Button variant="secondary" onPress={onBack} isDisabled={busy}>
          返回开通记录
        </Button>
        {draft.allowedActions.includes("submit") && (
          <Button onPress={onSubmit} isPending={busy}>
            确认开通试用
          </Button>
        )}
        {draft.allowedActions.includes("retry") && (
          <Button onPress={onRetry} isPending={busy}>
            重试学校库开通
          </Button>
        )}
      </div>
      {draft.status === "draft" && draft.service?.mode === "contract" && (
        <p className="onboarding-progress-note">
          合同方案已保存。审核流程尚未开放，不能直接提交开通。
        </p>
      )}
    </div>
  );
}
