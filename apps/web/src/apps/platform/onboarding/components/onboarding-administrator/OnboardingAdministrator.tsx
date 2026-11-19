import type {
  OnboardingAdministrator as Input,
  OnboardingDraft,
} from "@smart-sport/contracts";
import { SchemaForm } from "../../../../../shared/components/schema-form/SchemaForm";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { administratorFormSchema } from "../../onboarding-state";
export function OnboardingAdministrator({
  draft,
  formId,
  disabled,
  onSubmit,
  onReload,
  onPendingChange,
}: {
  draft: OnboardingDraft;
  formId: string;
  disabled: boolean;
  onSubmit: (input: Input, context: FormSubmissionContext) => Promise<void>;
  onPendingChange: (pending: boolean) => void;
  onReload: () => Promise<OnboardingDraft>;
}) {
  return (
    <SchemaForm
      id={formId}
      schema={administratorFormSchema}
      version={draft.version}
      scopeKey={`${draft.id}:administrator:${draft.version}`}
      disabled={disabled}
      submitLabel="设置学校管理员"
      onPendingChange={onPendingChange}
      onReload={async () => ({
        values: {},
        version: (await onReload()).version,
      })}
      onSubmit={onSubmit}
      columns={2}
      fields={[
        {
          name: "realName",
          label: "学校管理员姓名",
          placeholder: "请输入姓名",
        },
        {
          name: "account",
          label: "手机号或用户名",
          placeholder: "已有账号会追加本校身份",
        },
        {
          name: "email",
          label: "邮箱（可选）",
          type: "email",
          required: false,
          placeholder: "请输入邮箱",
        },
      ]}
      rule="已有账号只追加本校管理员身份，不修改其原密码与其他组织身份。新账号初始密码仅在本次创建结果中展示，首次登录必须改密。邮件通知尚未开放。"
    />
  );
}
