import {
  opsFailedTasksSchema,
  opsOverviewSchema,
  opsQueueFailuresSchema,
  opsQueueRetryResultSchema,
  opsRetryBodySchema,
  opsTenantMigrationsSchema,
  opsTenantRetryResultSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export const opsQueryKey = (identityId: string) =>
  ["platform-ops", identityId] as const;

export const opsOverviewOptions = (identityId: string) =>
  queryOptions({
    queryKey: [...opsQueryKey(identityId), "overview"],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(`/api/v1/ops/overview`, opsOverviewSchema, {
        signal,
      }),
  });

export const opsQueueFailuresOptions = (identityId: string) =>
  queryOptions({
    queryKey: [...opsQueryKey(identityId), "queue-failures"],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(`/api/v1/ops/queue-failures`, opsQueueFailuresSchema, {
        signal,
      }),
  });

export const opsTenantMigrationsOptions = (identityId: string) =>
  queryOptions({
    queryKey: [...opsQueryKey(identityId), "tenant-migrations"],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/ops/tenant-migrations`,
        opsTenantMigrationsSchema,
        { signal },
      ),
  });

export const opsFailedTasksOptions = (identityId: string) =>
  queryOptions({
    queryKey: [...opsQueryKey(identityId), "failed-tasks"],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(`/api/v1/ops/failed-tasks`, opsFailedTasksSchema, {
        signal,
      }),
  });

export async function retryQueueFailure(
  datasource: string,
  id: string,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/ops/queue-failures/${datasource}/${id}/retry`,
    opsQueueRetryResultSchema,
    { method: "POST", body: {}, ...context, notify: false },
  );
}

export async function retryTenantMigration(
  schoolId: string,
  version: number,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/ops/tenant-migrations/${schoolId}/retry`,
    opsTenantRetryResultSchema,
    {
      method: "POST",
      body: opsRetryBodySchema.parse({ version }),
      ...context,
      notify: false,
    },
  );
}

export async function refreshOps(client: QueryClient, identityId: string) {
  await client.invalidateQueries({ queryKey: opsQueryKey(identityId) });
}
