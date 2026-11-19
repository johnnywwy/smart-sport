import { Description, Label, Radio, RadioGroup } from "@heroui/react";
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
          : "合同方案可保存草稿；审核流程尚未开放，不能直接提交生效。"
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
              <Radio.Control>
                <Radio.Indicator />
              </Radio.Control>
              <Radio.Content>
                <Label>试用</Label>
                <Description>按平台配置开通试用服务</Description>
              </Radio.Content>
            </Radio>
            <Radio value="contract">
              <Radio.Control>
                <Radio.Indicator />
              </Radio.Control>
              <Radio.Content>
                <Label>合同</Label>
                <Description>先保存方案，审核后生效</Description>
              </Radio.Content>
            </Radio>
          </RadioGroup>
          <div className="onboarding-service-apps">
            <h3>开通的模块</h3>
            <p>组织权限和学校基础数据为必选应用。其他运动模块后续开放。</p>
          </div>
        </>
      )}
    </SchemaForm>
  );
}
