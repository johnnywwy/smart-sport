import {
  type CreateOrganizationRequest,
  createOrganizationRequestSchema,
  organizationCapabilitiesSchema,
  organizationListSchema,
  organizationSchema,
  type ToggleOrganizationRequest,
  toggleOrganizationRequestSchema,
  type UpdateOrganizationRequest,
  updateOrganizationRequestSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { organizationQueryString } from "../organization-state";

export const organizationQueryKey = (identityId: string) =>
  ["platform-organizations", identityId] as const;

export const organizationsListOptions = (
  identityId: string,
  query: TableQuery,
) =>
  queryOptions({
    queryKey: [...organizationQueryKey(identityId), "list", query],
    retry: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/orgs?${organizationQueryString(query)}`,
        organizationListSchema,
        { signal },
      ),
  });

export const organizationCapabilitiesOptions = (identityId: string) =>
  queryOptions({
    queryKey: [...organizationQueryKey(identityId), "options"],
    retry: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        "/api/v1/orgs/options",
        organizationCapabilitiesSchema,
        {
          signal,
        },
      ),
  });

export function createOrganization(
  input: CreateOrganizationRequest,
  context: FormSubmissionContext,
) {
  return apiClient.request("/api/v1/orgs", organizationSchema, {
    method: "POST",
    body: createOrganizationRequestSchema.parse(input),
    ...context,
    notify: false,
  });
}

export function updateOrganization(
  id: string,
  input: UpdateOrganizationRequest,
  context: FormSubmissionContext,
) {
  return apiClient.request(`/api/v1/orgs/${id}`, organizationSchema, {
    method: "PATCH",
    body: updateOrganizationRequestSchema.parse(input),
    ...context,
    notify: false,
  });
}

export function toggleOrganization(
  id: string,
  input: ToggleOrganizationRequest,
  signal?: AbortSignal,
) {
  return apiClient.request(`/api/v1/orgs/${id}/toggle`, organizationSchema, {
    method: "POST",
    body: toggleOrganizationRequestSchema.parse(input),
    ...(signal ? { signal } : {}),
    notify: false,
  });
}

export async function refreshOrganizations(
  client: QueryClient,
  identityId: string,
) {
  await client.invalidateQueries({
    queryKey: organizationQueryKey(identityId),
  });
}
