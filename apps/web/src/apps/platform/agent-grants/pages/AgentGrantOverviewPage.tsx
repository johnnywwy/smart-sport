import { useQueryClient } from "@tanstack/react-query";
import { ExportDialog } from "../../../../shared/components/export-dialog/ExportDialog";
import { AgentGrantOverviewList } from "../components/agent-grant-overview-list/AgentGrantOverviewList";
import { refreshAgentGrantOverview } from "../hooks/agent-grant-overview-requests";
import {
  useAgentGrantOverview,
  useAgentGrantOverviewExport,
  useAgentGrantOverviewQuery,
} from "../hooks/use-agent-grant-overview";
import "./AgentGrantOverviewPage.css";

export function AgentGrantOverviewPage({ identityId }: { identityId: string }) {
  const client = useQueryClient();
  const { query, setQuery } = useAgentGrantOverviewQuery();
  const data = useAgentGrantOverview(identityId, query);
  const exporter = useAgentGrantOverviewExport(query);
  return (
    <section className="agent-grant-overview-page">
      <AgentGrantOverviewList
        scopeKey={identityId}
        canExport={data.options.data?.canExport ?? false}
        onExport={() => exporter.setOpen(true)}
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
      <ExportDialog
        open={exporter.open}
        label="代理商授权总览"
        canViewSensitive={false}
        includeSensitive={false}
        busy={exporter.busy}
        onIncludeSensitiveChange={() => undefined}
        onOpenChange={exporter.setOpen}
        onConfirm={() => void exporter.requestExport()}
      />
    </section>
  );
}
