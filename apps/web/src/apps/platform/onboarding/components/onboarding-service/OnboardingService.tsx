import { Label, Radio, RadioGroup } from "@heroui/react";
import type {
  OnboardingDraft,
  OnboardingOptions,
  OnboardingStep,
} from "@smart-sport/contracts";
import { useState } from "react";
import { SchemaForm } from "../../../../../shared/components/schema-form/SchemaForm";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { serviceFormSchema } from "../../onboarding-state";
import "./OnboardingService.css";
export function OnboardingService({
  draft,
  options,
  formId,
  disabled,
  onSave,
  onReload,
  onPendingChange,
}: {
  draft: OnboardingDraft;
  options: OnboardingOptions;
  formId: string;
  disabled: boolean;
  onSave: (
    input: OnboardingStep,
    context: FormSubmissionContext,
  ) => Promise<void>;
  onPendingChange: (pending: boolean) => void;
  onReload: () => Promise<OnboardingDraft>;
}) {
  const [mode, setMode] = useState(draft.service?.mode ?? "trial");
  return (
    <SchemaForm
      id={formId}
      schema={serviceFormSchema}
      scopeKey={`${draft.id}:service:${draft.version}`}
      version={draft.version}
      initialValues={
        draft.service ?? {
          mode: "trial",
          apps: ["school", "org"],
          salesIdentityId: null,
        }
      }
      disabled={disabled}
      submitLabel="保存服务方案"
      onPendingChange={onPendingChange}
      onReload={async () => {
        const latest = await onReload();
        setMode(latest.service?.mode ?? "trial");
        return { values: { ...latest.service }, version: latest.version };
      }}
      onSubmit={async ({ version, ...data }, context) =>
        onSave({ step: 3, version, data }, context)
      }
      fields={[
        ...(mode === "contract"
          ? [
              {
                name: "contractNo",
                label: "合同编号",
                placeholder: "请输入合同编号",
              },
              {
                name: "serviceStart",
                label: "服务开始日期",
                type: "date" as const,
              },
              {
                name: "serviceEnd",
                label: "服务结束日期",
                type: "date" as const,
              },
            ]
          : []),
        {
          name: "salesIdentityId",
          label: "负责销售（可选）",
          required: false,
          type: "select",
          options: [
            { value: "", label: "暂不指定" },
            ...options.sales.map((row) => ({ value: row.id, label: row.name })),
          ],
        },
      ]}
      columns={2}
      rule={
        mode === "trial"
          ? "试用期与宽限期采用平台当前配置，不手动填写或提前计算生效日期。"
          : "合同提交后生成服务申请，审核通过才创建正式服务并自动进入开通；驳回后可修改重提。"
      }
      beforeFields={<p className="onboarding-service-heading">服务类型</p>}
    >
      {({ values, disabled, setValue }) => (
        <>
          <RadioGroup
            className="onboarding-service-mode"
            aria-label="服务类型"
            value={String(values.mode)}
            isDisabled={disabled}
            onChange={(next) => {
              setMode(next as "trial" | "contract");
              setValue("mode", next);
            }}
          >
            <Radio value="trial">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                <Label>
                  <span className="onboarding-service-title">试用</span>
                  <span className="onboarding-service-description">
                    按平台配置开通试用服务
                  </span>
                </Label>
              </Radio.Content>
            </Radio>
            <Radio value="contract">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                <Label>
                  <span className="onboarding-service-title">合同</span>
                  <span className="onboarding-service-description">
                    提交后等待审核，通过才开通
                  </span>
                </Label>
              </Radio.Content>
            </Radio>
          </RadioGroup>
          <div className="onboarding-service-apps">
            <h3>开通的模块</h3>
            <p>
              基础信息（必选），包含组织和学校基础数据。其他运动模块后续开放。
            </p>
          </div>
        </>
      )}
    </SchemaForm>
  );
}
