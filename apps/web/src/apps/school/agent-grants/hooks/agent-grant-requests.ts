import {
  type AgentGrantOptions,
  agentGrantListQuerySchema,
  agentGrantListSchema,
  agentGrantMutationResultSchema,
  agentGrantOptionsSchema,
  type CreateAgentGrant,
  createAgentGrantSchema,
  type RevokeAgentGrant,
  revokeAgentGrantSchema,
  type UpdateAgentGrant,
  updateAgentGrantSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export type AgentGrantScope = {
  identityId: string;
  schoolId: string;
};

export const initialAgentGrantQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
});

const defaults = { staleTime: 15_000, retry: false } as const;
const basePath = (scope: AgentGrantScope, id?: string) =>
  `/api/v1/schools/${scope.schoolId}/agent-grants${id ? `/${id}` : ""}`;

export const agentGrantKey = (scope: AgentGrantScope) =>
  ["school-agent-grants", scope.identityId, scope.schoolId] as const;

function queryString(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

function listInput(query: TableQuery) {
  const status = query.filters.status;
  return agentGrantListQuerySchema.parse({
    page: query.page,
    pageSize: query.pageSize,
    ...(status ? { status } : {}),
  });
}

export function agentGrantListOptions(
  scope: AgentGrantScope,
  query: TableQuery,
) {
  const input = listInput(query);
  return queryOptions({
    ...defaults,
    queryKey: [...agentGrantKey(scope), "list", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}?${queryString(input)}`,
        agentGrantListSchema,
        { signal, notify: false },
      ),
  });
}

export function agentGrantOptionsOptions(scope: AgentGrantScope) {
  return queryOptions({
    ...defaults,
    staleTime: 60_000,
    queryKey: [...agentGrantKey(scope), "options"],
    queryFn: ({ signal }): Promise<AgentGrantOptions> =>
      apiClient.request(`${basePath(scope)}/options`, agentGrantOptionsSchema, {
        signal,
        notify: false,
      }),
  });
}

export function createAgentGrant(
  scope: AgentGrantScope,
  input: CreateAgentGrant,
  context: FormSubmissionContext,
) {
  return apiClient.request(basePath(scope), agentGrantMutationResultSchema, {
    method: "POST",
    body: createAgentGrantSchema.parse(input),
    ...context,
  });
}

export function updateAgentGrant(
  scope: AgentGrantScope,
  id: string,
  input: UpdateAgentGrant,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    basePath(scope, id),
    agentGrantMutationResultSchema,
    {
      method: "PATCH",
      body: updateAgentGrantSchema.parse(input),
      ...context,
    },
  );
}

export function revokeAgentGrant(
  scope: AgentGrantScope,
  id: string,
  input: RevokeAgentGrant,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${basePath(scope, id)}/revoke`,
    agentGrantMutationResultSchema,
    {
      method: "POST",
      body: revokeAgentGrantSchema.parse(input),
      ...context,
    },
  );
}

export async function refreshAgentGrants(
  client: QueryClient,
  scope: AgentGrantScope,
) {
  await client.invalidateQueries({
    queryKey: agentGrantKey(scope),
    refetchType: "none",
  });
  await Promise.all([
    client.invalidateQueries({ queryKey: [...agentGrantKey(scope), "list"] }),
    client.invalidateQueries({
      queryKey: [...agentGrantKey(scope), "options"],
    }),
  ]);
}
