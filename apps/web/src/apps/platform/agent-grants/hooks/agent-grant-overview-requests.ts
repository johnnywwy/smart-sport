import {
  agentGrantOverviewListSchema,
  agentGrantOverviewOptionsSchema,
  agentGrantOverviewQuerySchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import { agentGrantOverviewQueryString } from "../agent-grant-overview-state";

export const agentGrantOverviewKey = (identityId: string) =>
  ["platform-agent-grants", identityId] as const;

const defaults = { staleTime: 15_000, retry: false } as const;

export function agentGrantOverviewListOptions(
  identityId: string,
  query: TableQuery,
) {
  // 先过公共查询契约，再拼请求串，避免把无关筛选字段发给服务端。
  agentGrantOverviewQuerySchema.parse({
    page: query.page,
    pageSize: query.pageSize,
    ...(query.keyword ? { keyword: query.keyword } : {}),
    ...(query.filters.status ? { status: query.filters.status } : {}),
  });
  return queryOptions({
    ...defaults,
    queryKey: [...agentGrantOverviewKey(identityId), "list", query],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/platform/agent-grants?${agentGrantOverviewQueryString(query)}`,
        agentGrantOverviewListSchema,
        { signal, notify: false },
      ),
  });
}

export function agentGrantOverviewOptionsOptions(identityId: string) {
  return queryOptions({
    ...defaults,
    staleTime: 60_000,
    queryKey: [...agentGrantOverviewKey(identityId), "options"],
    queryFn: ({ signal }) =>
      apiClient.request(
        "/api/v1/platform/agent-grants/options",
        agentGrantOverviewOptionsSchema,
        { signal, notify: false },
      ),
  });
}

export async function refreshAgentGrantOverview(
  client: QueryClient,
  identityId: string,
) {
  await client.invalidateQueries({
    queryKey: agentGrantOverviewKey(identityId),
  });
}
