import { useQueryClient } from "@tanstack/react-query";
import { AgentGrantOverviewList } from "../components/agent-grant-overview-list/AgentGrantOverviewList";
import { refreshAgentGrantOverview } from "../hooks/agent-grant-overview-requests";
import {
  useAgentGrantOverview,
  useAgentGrantOverviewQuery,
} from "../hooks/use-agent-grant-overview";
import "./AgentGrantOverviewPage.css";

export function AgentGrantOverviewPage({ identityId }: { identityId: string }) {
  const client = useQueryClient();
  const { query, setQuery } = useAgentGrantOverviewQuery();
  const data = useAgentGrantOverview(identityId, query);
  return (
    <section className="agent-grant-overview-page">
      <AgentGrantOverviewList
        scopeKey={identityId}
        canExport={data.options.data?.canExport ?? false}
        data={
          data.list.data ?? {
            items: [],
            total: 0,
            page: query.page,
            pageSize: query.pageSize,
          }
        }
        query={query}
        onQueryChange={setQuery}
        status={{
          loading: data.list.isPending,
          error: data.list.isError,
          onRetry: () => {
            void data.list.refetch();
            void refreshAgentGrantOverview(client, identityId);
          },
        }}
      />
    </section>
  );
}
