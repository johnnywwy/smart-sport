import {
  agentGrantOverviewListSchema,
  agentGrantOverviewOptionsSchema,
  agentGrantOverviewQuerySchema,
  type ExportRequest,
  type ExportResult,
  exportResultSchema,
  type FileDownload,
  fileDownloadSchema,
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

/** 平台导出走平台接口登记异步任务，不复用单校导出路径。 */
export function createAgentGrantOverviewExport(
  input: Extract<ExportRequest, { feature: "agent-grant-overview" }>,
  context: { signal?: AbortSignal; idempotencyKey?: string } = {},
): Promise<ExportResult> {
  return apiClient.request(
    "/api/v1/platform/agent-grants/exports",
    exportResultSchema,
    {
      method: "POST",
      body: input,
      ...context,
    },
  );
}

/** 平台导出产物没有学校归属，用平台文件入口换取签名链接。 */
export function loadAgentGrantOverviewFileUrl(
  fileId: string,
  signal?: AbortSignal,
): Promise<FileDownload> {
  return apiClient.request(
    `/api/v1/platform/files/${fileId}/url`,
    fileDownloadSchema,
    { ...(signal ? { signal } : {}), notify: false },
  );
}

export async function refreshAgentGrantOverview(
  client: QueryClient,
  identityId: string,
) {
  await client.invalidateQueries({
    queryKey: agentGrantOverviewKey(identityId),
  });
}
