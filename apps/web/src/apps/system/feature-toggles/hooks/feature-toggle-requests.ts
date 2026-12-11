import {
  type FeatureToggleSet,
  featureToggleListSchema,
  featureToggleSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export const featureToggleQueryKey = (identityId: string) =>
  ["feature-toggles", identityId] as const;

export const featureToggleListOptions = (identityId: string) =>
  queryOptions({
    queryKey: featureToggleQueryKey(identityId),
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(`/api/v1/feature-toggles`, featureToggleListSchema, {
        signal,
      }),
  });

export async function refreshFeatureToggles(
  client: QueryClient,
  identityId: string,
) {
  await client.invalidateQueries({
    queryKey: featureToggleQueryKey(identityId),
  });
  await client.invalidateQueries({
    queryKey: [identityId, "available-modules"],
  });
  await client.invalidateQueries({ queryKey: [identityId, "module-menus"] });
}

export function setFeatureToggle(
  input: FeatureToggleSet,
  context: FormSubmissionContext,
) {
  return apiClient.request(`/api/v1/feature-toggles`, featureToggleSchema, {
    method: "POST",
    body: input,
    idempotencyKey: context.idempotencyKey,
    signal: context.signal,
  });
}

export function deleteFeatureToggle(
  id: string,
  version: number,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/feature-toggles/${id}`,
    featureToggleSchema,
    {
      method: "DELETE",
      body: { version },
      idempotencyKey: context.idempotencyKey,
      signal: context.signal,
    },
  );
}
