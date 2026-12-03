import {
  type SubscriptionRequestApprove,
  type SubscriptionRequestCreate,
  type SubscriptionRequestReject,
  subscriptionDetailSchema,
  subscriptionRequestApproveSchema,
  subscriptionRequestOptionsSchema,
  subscriptionRequestRejectSchema,
  subscriptionRequestSchema,
  subscriptionRequestsSchema,
  subscriptionsSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { subscriptionQueryString } from "../subscription-state";

export const subscriptionQueryKey = (identityId: string) =>
  ["platform-subscriptions", identityId] as const;

export const subscriptionsListOptions = (
  identityId: string,
  query: TableQuery,
) =>
  queryOptions({
    queryKey: [...subscriptionQueryKey(identityId), "list", query],
    retry: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/subscriptions?${subscriptionQueryString(query)}`,
        subscriptionsSchema,
        { signal },
      ),
  });

export const subscriptionDetailOptions = (
  identityId: string,
  schoolId: string | null,
) =>
  queryOptions({
    queryKey: [...subscriptionQueryKey(identityId), "detail", schoolId],
    enabled: !!schoolId,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/subscriptions/${schoolId}`,
        subscriptionDetailSchema,
        { signal },
      ),
  });

export const subscriptionRequestsOptions = (
  identityId: string,
  schoolId: string | null,
) =>
  queryOptions({
    queryKey: [...subscriptionQueryKey(identityId), "requests", schoolId],
    enabled: !!schoolId,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/subscriptions/${schoolId}/requests?page=1&pageSize=50`,
        subscriptionRequestsSchema,
        { signal },
      ),
  });

export const subscriptionCapabilitiesOptions = (
  identityId: string,
  schoolId: string | null,
) =>
  queryOptions({
    queryKey: [...subscriptionQueryKey(identityId), "options", schoolId],
    enabled: !!schoolId,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/subscriptions/${schoolId}/requests/options`,
        subscriptionRequestOptionsSchema,
        { signal },
      ),
  });

export async function createSubscriptionRequest(
  schoolId: string,
  input: SubscriptionRequestCreate,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/subscriptions/${schoolId}/requests`,
    subscriptionRequestSchema,
    { method: "POST", body: input, ...context, notify: false },
  );
}

export async function approveSubscriptionRequest(
  schoolId: string,
  id: string,
  input: SubscriptionRequestApprove,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/subscriptions/${schoolId}/requests/${id}/approve`,
    subscriptionRequestSchema,
    {
      method: "POST",
      body: subscriptionRequestApproveSchema.parse(input),
      ...context,
      notify: false,
    },
  );
}

export async function rejectSubscriptionRequest(
  schoolId: string,
  id: string,
  input: SubscriptionRequestReject,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/subscriptions/${schoolId}/requests/${id}/reject`,
    subscriptionRequestSchema,
    {
      method: "POST",
      body: subscriptionRequestRejectSchema.parse(input),
      ...context,
      notify: false,
    },
  );
}

export async function refreshSubscriptions(
  client: QueryClient,
  identityId: string,
) {
  await client.invalidateQueries({
    queryKey: subscriptionQueryKey(identityId),
  });
  for (const key of [
    "available-modules",
    "module-menus",
    "available-apps",
    "current-menus",
  ])
    void client.invalidateQueries({ queryKey: [identityId, key] });
}
