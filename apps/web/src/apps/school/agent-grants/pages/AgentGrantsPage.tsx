import { type ReactNode, useState } from "react";
import type { AgentGrantRow, AgentGrantTarget } from "../agent-grant-state";
import { AgentGrantFlow } from "../components/agent-grant-flow/AgentGrantFlow";
import { AgentGrantForm } from "../components/agent-grant-form/AgentGrantForm";
import { AgentGrantList } from "../components/agent-grant-list/AgentGrantList";
import {
  type AgentGrantScope,
  initialAgentGrantQuery,
} from "../hooks/agent-grant-requests";
import { useAgentGrantFlow } from "../hooks/use-agent-grant-flow";
import { useAgentGrantMutations } from "../hooks/use-agent-grant-mutations";
import { useAgentGrants } from "../hooks/use-agent-grants";
import "./AgentGrantsPage.css";

export function AgentGrantsPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  return (
    <AgentGrantWorkspace
      key={`${identityId}:${schoolId}`}
      scope={{ identityId, schoolId }}
      schoolPicker={schoolPicker}
    />
  );
}

function AgentGrantWorkspace({
  scope,
  schoolPicker,
}: {
  scope: AgentGrantScope;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialAgentGrantQuery);
  const [target, setTarget] = useState<AgentGrantTarget | null>(null);
  const [flowing, setFlowing] = useState(false);
  const [prefill, setPrefill] = useState<AgentGrantRow | undefined>(undefined);
  const data = useAgentGrants(scope, query);
  const mutations = useAgentGrantMutations(scope);
  const flow = useAgentGrantFlow(scope);
  const page = data.list.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };

  if (flowing) {
    return (
      <section className="agent-grants-page">
        {schoolPicker && (
          <div className="agent-grants-flow-picker">{schoolPicker}</div>
        )}
        <AgentGrantFlow
          flow={flow}
          options={data.options.data ?? null}
          prefill={prefill}
          onExit={() => {
            setFlowing(false);
            setPrefill(undefined);
          }}
        />
      </section>
    );
  }

  return (
    <section className="agent-grants-page">
      <AgentGrantList
        scopeKey={JSON.stringify(scope)}
        headingAccessory={schoolPicker}
        data={page}
        query={query}
        onQueryChange={setQuery}
        status={{
          loading: data.list.isPending,
          error: data.list.isError,
          onRetry: () => void data.list.refetch(),
        }}
        canCreate={data.options.data?.canCreate ?? false}
        onCreate={(row) => {
          flow.restart();
          setPrefill(row);
          setFlowing(true);
        }}
        onOpen={setTarget}
      />
      {target && (
        <AgentGrantForm
          scopeKey={JSON.stringify([scope, target.mode, target.row.id])}
          target={target}
          mutations={mutations}
          validToMax={data.options.data?.validToMax ?? null}
          onClose={() => setTarget(null)}
        />
      )}
    </section>
  );
}
