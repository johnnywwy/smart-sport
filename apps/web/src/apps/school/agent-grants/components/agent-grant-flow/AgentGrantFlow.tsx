import { Button, Spinner } from "@heroui/react";
import {
  type AgentGrantOptions,
  revokeAgentGrantSchema,
} from "@smart-sport/contracts";
import { useState } from "react";
import { SchemaForm } from "../../../../../shared/components/schema-form/SchemaForm";
import { StepFlow } from "../../../../../shared/components/step-flow/StepFlow";
import {
  type AgentGrantRow,
  agentGrantCreateFormSchema,
  agentGrantExcludedItems,
  agentGrantPermissionSummary,
  formatShanghaiDate,
} from "../../agent-grant-state";
import type { useAgentGrantFlow } from "../../hooks/use-agent-grant-flow";
import { AgentGrantPermissions } from "../agent-grant-permissions/AgentGrantPermissions";
import "./AgentGrantFlow.css";

const steps = ["设置授权", "已生效", "收回确认"] as const;

export function AgentGrantFlow({
  flow,
  options,
  prefill,
  onExit,
}: {
  flow: ReturnType<typeof useAgentGrantFlow>;
  options: AgentGrantOptions | null;
  prefill?: AgentGrantRow | undefined;
  onExit: () => void;
}) {
  const [draft, setDraft] = useState<string[]>(prefill?.permissions ?? []);
  const agentChoices = (options?.agents ?? []).map((item) => ({
    value: item.id,
    label: item.name,
  }));
  const maxDate = options?.validToMax
    ? formatShanghaiDate(options.validToMax)
    : undefined;
  const created = flow.created;
  const submitted = flow.submitted;
  const createdAgentName =
    options?.agents.find((item) => item.id === submitted?.agentId)?.name ??
    "该代理商";

  return (
    <section className="agent-grant-flow">
      <header className="agent-grant-flow-heading">
        <div>
          <h1>授权代理商</h1>
          <p>设置授权 → 已生效 → 收回确认；到期日必填且最晚到当前学年结束。</p>
        </div>
        <Button variant="ghost" onPress={onExit}>
          返回列表
        </Button>
      </header>
      <StepFlow steps={steps} current={flow.step} columns={steps.length}>
        {flow.step === 1 && (
          <div className="agent-grant-flow-panel">
            {options && options.agents.length === 0 && (
              <div className="agent-grant-flow-notice" role="status">
                平台还没有可授权的代理商，请联系平台管理员先创建代理商机构。
              </div>
            )}
            {!options?.validToMax && (
              <div className="agent-grant-flow-notice danger" role="alert">
                尚未设置当前学年，暂时不能授权。请先由管理员配置当前学年。
              </div>
            )}
            <SchemaForm
              scopeKey={`agent-grant-create:${prefill?.id ?? "new"}`}
              schema={agentGrantCreateFormSchema()}
              fields={[
                {
                  name: "agentId",
                  label: "代理商",
                  type: "select" as const,
                  required: true,
                  options: agentChoices,
                  validationMessage: "请选择要授权的代理商",
                },
                {
                  name: "validTo",
                  label: "有效期至",
                  type: "date" as const,
                  required: true,
                  ...(maxDate ? { description: `最晚 ${maxDate}` } : {}),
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
                agentId: prefill?.agentId ?? "",
                validTo: prefill ? formatShanghaiDate(prefill.validTo) : "",
                permissions: prefill?.permissions ?? [],
              }}
              submitLabel="授权并生效"
              disabled={!options?.validToMax}
              onSubmit={async (values, context) => {
                await flow.submit(values, context);
              }}
            >
              {() => (
                <div className="agent-grant-preview">
                  <div>
                    <h3>对方能做的</h3>
                    <p>
                      {draft.length > 0
                        ? agentGrantPermissionSummary(draft)
                        : "还没有勾选任何动作"}
                    </p>
                  </div>
                  <div>
                    <h3>任何授权都不包括的</h3>
                    <ul>
                      {agentGrantExcludedItems.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </SchemaForm>
          </div>
        )}
        {flow.step === 2 && created && submitted && (
          <div className="agent-grant-flow-panel">
            <div className="agent-grant-flow-card">
              <h2>授权已生效</h2>
              <p>
                已授权给 <strong>{createdAgentName}</strong>
                ，对方马上可以按范围协助操作。
              </p>
              <dl className="agent-grant-flow-fields">
                <div>
                  <dt>代理商</dt>
                  <dd>{createdAgentName}</dd>
                </div>
                <div>
                  <dt>有效期至</dt>
                  <dd>{formatShanghaiDate(submitted.validTo)}</dd>
                </div>
                <div className="agent-grant-flow-full">
                  <dt>可以做的事</dt>
                  <dd>{agentGrantPermissionSummary(submitted.permissions)}</dd>
                </div>
                <div className="agent-grant-flow-full">
                  <dt>任何授权都不包括的</dt>
                  <dd>{agentGrantExcludedItems.join("、")}</dd>
                </div>
              </dl>
              <div className="agent-grant-flow-actions">
                <Button onPress={onExit}>返回列表</Button>
                <Button variant="secondary" onPress={flow.toRevokeStep}>
                  收回授权
                </Button>
              </div>
            </div>
          </div>
        )}
        {flow.step === 3 && (
          <div className="agent-grant-flow-panel">
            {flow.revoked ? (
              <div className="agent-grant-flow-card">
                <h2>已收回授权</h2>
                <p>
                  对方马上不能再查看或操作本校数据，已做过的操作保留在操作记录里。
                </p>
                <div className="agent-grant-flow-actions">
                  <Button onPress={onExit}>返回列表</Button>
                  <Button variant="secondary" onPress={flow.restart}>
                    再授权一次
                  </Button>
                </div>
              </div>
            ) : created ? (
              <SchemaForm
                scopeKey={`agent-grant-revoke:${created.id}`}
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
                version={created.version}
                submitLabel="收回授权"
                rule="收回后对方马上不能再查看和操作本校数据；已经做过的操作保留在操作记录里。"
                onSubmit={async (values, context) => {
                  await flow.revoke(created.id, values, context);
                }}
              />
            ) : (
              <p className="agent-grant-flow-hint">
                请先完成授权，或从列表里对已有授权点“收回”。
              </p>
            )}
          </div>
        )}
      </StepFlow>
      {!options && (
        <p className="agent-grant-flow-hint">
          <Spinner size="sm" /> 正在加载可授权的代理商…
        </p>
      )}
    </section>
  );
}
