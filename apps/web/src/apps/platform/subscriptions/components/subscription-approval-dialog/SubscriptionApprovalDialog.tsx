import type {
  SubscriptionRequest,
  SubscriptionRequestApprove,
  SubscriptionRequestReject,
} from "@smart-sport/contracts";
import {
  subscriptionRequestApproveSchema,
  subscriptionRequestRejectSchema,
} from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import {
  formatShanghaiDate,
  subscriptionRequestTypeNames,
} from "../../subscription-state";
import "./SubscriptionApprovalDialog.css";

export function SubscriptionApprovalDialog({
  mode,
  identityId,
  schoolId,
  row,
  onClose,
  onApprove,
  onReject,
}: {
  mode: "approve" | "reject";
  identityId: string;
  schoolId: string;
  row: SubscriptionRequest;
  onClose: () => void;
  onApprove: (
    input: SubscriptionRequestApprove,
    context: FormSubmissionContext,
  ) => Promise<unknown>;
  onReject: (
    input: SubscriptionRequestReject,
    context: FormSubmissionContext,
  ) => Promise<unknown>;
}) {
  const summary = (
    <dl className="subscription-approval-summary">
      <div>
        <dt>申请</dt>
        <dd>
          {subscriptionRequestTypeNames[row.type]} · {row.no}
        </dd>
      </div>
      <div>
        <dt>目标服务期</dt>
        <dd>
          {formatShanghaiDate(row.serviceStart)} 至{" "}
          {formatShanghaiDate(row.serviceEnd)}
        </dd>
      </div>
      <div>
        <dt>提交人</dt>
        <dd>{row.requesterName ?? "未知"}</dd>
      </div>
    </dl>
  );
  const common = {
    isOpen: true,
    scopeKey: `${identityId}:${schoolId}:${row.id}:${mode}`,
    dialogClassName: "subscription-approval-dialog",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
    beforeForm: summary,
    version: row.version,
  };
  if (mode === "approve")
    return (
      <FormDialog
        {...common}
        title="通过服务申请"
        description="通过后服务期与应用立即生效，发起人会收到站内消息。"
        schema={subscriptionRequestApproveSchema}
        fields={[
          {
            name: "comment",
            label: "审核意见（选填）",
            type: "textarea" as const,
            placeholder: "例如：合同编号与用章已核对",
            validationMessage: "审核意见最多 500 字",
          },
        ]}
        initialValues={{ comment: "" }}
        submitLabel="通过申请"
        rule="通过后写入服务历史与操作记录；不能修改申请内容。"
        onSubmit={async (values, context) => {
          await onApprove(values, context);
        }}
      />
    );
  return (
    <FormDialog
      {...common}
      title="驳回服务申请"
      description="驳回后现有服务不变，发起人会收到驳回原因。"
      schema={subscriptionRequestRejectSchema}
      fields={[
        {
          name: "comment",
          label: "驳回原因",
          type: "textarea" as const,
          required: true,
          placeholder: "例如：合同编号与盖章文件不一致",
          validationMessage: "请填写驳回原因，最多 500 字",
        },
      ]}
      initialValues={{ comment: "" }}
      submitLabel="驳回申请"
      rule="驳回原因会随申请记录和站内消息保存。"
      onSubmit={async (values, context) => {
        await onReject(values, context);
      }}
    />
  );
}
