import {
  tenantExportResultSchema,
  tenantSchema,
  tenantVersionSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export const tenantQueryKey = (identityId: string, schoolId: string | null) =>
  ["platform-tenants", identityId, schoolId] as const;

export const tenantDetailOptions = (
  identityId: string,
  schoolId: string | null,
) =>
  queryOptions({
    queryKey: tenantQueryKey(identityId, schoolId),
    enabled: !!schoolId,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(`/api/v1/tenants/${schoolId}`, tenantSchema, {
        signal,
      }),
  });

export async function exportTenantSchool(
  schoolId: string,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/tenants/${schoolId}/export`,
    tenantExportResultSchema,
    { method: "POST", body: {}, ...context, notify: false },
  );
}

export async function archiveTenantSchool(
  schoolId: string,
  version: number,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/tenants/${schoolId}/archive`,
    tenantSchema,
    {
      method: "POST",
      body: tenantVersionSchema.parse({ version }),
      ...context,
      notify: false,
    },
  );
}

export async function destroyTenantSchool(
  schoolId: string,
  version: number,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/tenants/${schoolId}/destroy`,
    tenantSchema,
    {
      method: "POST",
      body: tenantVersionSchema.parse({ version }),
      ...context,
      notify: false,
    },
  );
}

export async function refreshTenant(
  client: QueryClient,
  identityId: string,
  schoolId: string | null,
) {
  await client.invalidateQueries({
    queryKey: tenantQueryKey(identityId, schoolId),
  });
}
