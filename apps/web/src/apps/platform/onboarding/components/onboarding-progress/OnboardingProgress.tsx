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
            ? "确认后创建学校与服务并进入开通；合同模式将先生成审核申请。"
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
            确认开通
          </Button>
        )}
        {draft.allowedActions.includes("retry") && (
          <Button onPress={onRetry} isPending={busy}>
            重试学校库开通
          </Button>
        )}
      </div>
      {draft.status === "review" && (
        <p className="onboarding-progress-note">
          合同申请已提交，等待平台审核。审核通过后将自动进入学校库开通，无需再次提交。
        </p>
      )}
    </div>
  );
}
