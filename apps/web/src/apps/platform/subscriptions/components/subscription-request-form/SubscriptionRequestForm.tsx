import type {
  SubscriptionDetail,
  SubscriptionRequestCreate,
  SubscriptionRequestType,
} from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import {
  dateInputValue,
  subscriptionRequestFormSchema,
} from "../../subscription-state";
import "./SubscriptionRequestForm.css";

export function SubscriptionRequestForm({
  identityId,
  schoolId,
  detail,
  initialType,
  onClose,
  onSubmit,
}: {
  identityId: string;
  schoolId: string;
  detail: SubscriptionDetail;
  initialType: SubscriptionRequestType;
  onClose: () => void;
  onSubmit: (
    input: SubscriptionRequestCreate,
    context: FormSubmissionContext,
  ) => Promise<unknown>;
}) {
  return (
    <FormDialog
      isOpen
      scopeKey={`${identityId}:${schoolId}:subscription-request`}
      dialogClassName="subscription-request-form"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`提交服务申请 · ${detail.schoolName}`}
      description="提交后生成平台待办，审核通过前不会改变现有服务。"
      beforeForm={
        <dl className="subscription-request-current">
          <div>
            <dt>当前服务期</dt>
            <dd>
              {dateInputValue(detail.serviceStart)} 至{" "}
              {dateInputValue(detail.serviceEnd)}
            </dd>
          </div>
          <div>
            <dt>当前合同</dt>
            <dd>{detail.contractNo ?? "试用（未签合同）"}</dd>
          </div>
        </dl>
      }
      schema={subscriptionRequestFormSchema(detail.salesIdentityId)}
      fields={[
        {
          name: "type",
          label: "申请类型",
          type: "select" as const,
          required: true,
          options: [
            { value: "renew", label: "续约" },
            { value: "change", label: "变更应用" },
          ],
          validationMessage: "请选择续约或变更应用",
        },
        {
          name: "contractNo",
          label: "合同编号",
          type: "text" as const,
          placeholder: "例如：HT-2026-0001",
          description: "续约必须填写合同编号；留空表示按试用处理。",
        },
        {
          name: "serviceStart",
          label: "服务开始日期",
          type: "date" as const,
          required: true,
          validationMessage: "请选择服务开始日期",
        },
        {
          name: "serviceEnd",
          label: "服务结束日期",
          type: "date" as const,
          required: true,
          validationMessage: "请选择服务结束日期，且不能早于开始日期",
        },
        {
          name: "graceDays",
          label: "宽限期（天）",
          type: "number" as const,
          required: true,
          description: "到期后只读保留的天数，0 表示到期次日直接停用。",
          validationMessage: "宽限期为 0 到 365 的整数",
        },
      ]}
      initialValues={{
        type: initialType,
        contractNo: detail.contractNo ?? "",
        serviceStart: dateInputValue(detail.serviceStart),
        serviceEnd: dateInputValue(detail.serviceEnd),
        graceDays: detail.graceDays,
      }}
      submitLabel="提交申请"
      rule="基础应用随服务期自动开通；申请审核通过后立即生效，驳回不改变现有服务。"
      onSubmit={async (values, context) => {
        await onSubmit(values, context);
      }}
    />
  );
}
