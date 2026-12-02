import { revokeAgentGrantSchema } from "@smart-sport/contracts";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import {
  type AgentGrantTarget,
  agentGrantExcludedItems,
  agentGrantPermissionSummary,
  agentGrantUpdateFormSchema,
  formatShanghaiDate,
} from "../../agent-grant-state";
import type { useAgentGrantMutations } from "../../hooks/use-agent-grant-mutations";
import { AgentGrantPermissions } from "../agent-grant-permissions/AgentGrantPermissions";
import "./AgentGrantForm.css";

export function AgentGrantForm({
  scopeKey,
  target,
  mutations,
  validToMax,
  onClose,
}: {
  scopeKey: string;
  target: AgentGrantTarget;
  mutations: ReturnType<typeof useAgentGrantMutations>;
  validToMax: string | null;
  onClose: () => void;
}) {
  const row = target.row;
  const [draft, setDraft] = useState<string[]>(row.permissions);
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "agent-grant-form",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };
  const summary = (
    <dl className="agent-grant-summary">
      <div>
        <dt>代理商</dt>
        <dd>{row.agentName}</dd>
      </div>
      <div>
        <dt>状态</dt>
        <dd>{row.status === "active" ? "生效中" : "已过期"}</dd>
      </div>
    </dl>
  );

  if (target.mode === "revoke") {
    return (
      <FormDialog
        {...common}
        title={`收回对${row.agentName}的授权？`}
        description="收回后对方马上不能再查看和操作本校数据。"
        beforeForm={summary}
        schema={revokeAgentGrantSchema}
        fields={[
          {
            name: "reason",
            label: "收回原因",
            type: "textarea" as const,
            required: true,
            placeholder: "例如：合作已结束",
            validationMessage: "请填写收回原因，最多 200 字",
          },
        ]}
        initialValues={{ reason: "" }}
        version={row.version}
        submitLabel="收回授权"
        rule="已经做过的操作保留在操作记录里。"
        onSubmit={async (values, context) => {
          await mutations.revoke(row.id, values, context);
        }}
      />
    );
  }

  return (
    <FormDialog
      {...common}
      title={`调整授权 · ${row.agentName}`}
      description="调整后马上生效，并记入操作记录。"
      beforeForm={summary}
      schema={agentGrantUpdateFormSchema(row.version)}
      fields={[
        {
          name: "validTo",
          label: "有效期至",
          type: "date" as const,
          required: true,
          ...(validToMax
            ? { description: `最晚 ${formatShanghaiDate(validToMax)}` }
            : {}),
          validationMessage: "请选择到期日，最晚到当前学年结束",
        },
        {
          name: "permissions",
          label: "可以做的事",
          type: "custom" as const,
          required: true,
          fullWidth: true,
          validationMessage: "请至少勾选一项授权",
          render: ({ value, disabled, onChange }) => (
            <AgentGrantPermissions
              value={Array.isArray(value) ? (value as string[]) : []}
              disabled={disabled}
              onChange={(next) => {
                setDraft(next);
                onChange(next);
              }}
            />
          ),
        },
      ]}
      initialValues={{
        validTo: formatShanghaiDate(row.validTo),
        permissions: row.permissions,
      }}
      version={row.version}
      submitLabel="保存"
      rule={`当前：${agentGrantPermissionSummary(row.permissions)}。任何授权都不包括：${agentGrantExcludedItems.join("、")}。`}
      onSubmit={async (values, context) => {
        await mutations.update(row.id, values, context);
      }}
      onReload={async () => ({
        values: {
          validTo: formatShanghaiDate(row.validTo),
          permissions: row.permissions,
        },
        version: row.version,
      })}
    >
      {() => (
        <p className="agent-grant-form-preview">
          对方能做的：
          {draft.length > 0
            ? agentGrantPermissionSummary(draft)
            : "还没有勾选任何动作"}
        </p>
      )}
    </FormDialog>
  );
}
