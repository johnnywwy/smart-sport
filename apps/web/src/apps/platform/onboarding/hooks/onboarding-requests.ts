import {
  completeOnboardingSchema,
  type OnboardingAdministrator,
  type OnboardingDraft,
  type OnboardingStep,
  onboardingAdministratorResultSchema,
  onboardingAdministratorSchema,
  onboardingDraftSchema,
  onboardingListSchema,
  onboardingOptionsSchema,
  onboardingStepSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { Parser } from "../../../../shared/api/types";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { ApiError } from "../../../../shared/errors/api-error";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { onboardingQueryString } from "../onboarding-state";

export const onboardingListOptions = (identityId: string, query: TableQuery) =>
  queryOptions({
    queryKey: [identityId, "onboarding-list", query],
    retry: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/onboarding?${onboardingQueryString(query)}`,
        onboardingListSchema,
        { signal },
      ),
  });
export const onboardingCapabilitiesOptions = (identityId: string) =>
  queryOptions({
    queryKey: [identityId, "onboarding-options"],
    retry: false,
    queryFn: ({ signal }) =>
      apiClient.request("/api/v1/onboarding/options", onboardingOptionsSchema, {
        signal,
      }),
  });
export const onboardingDetailOptions = (
  identityId: string,
  id: string | null,
) =>
  queryOptions<OnboardingDraft>({
    queryKey: [identityId, "onboarding-detail", id],
    enabled: !!id,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (query) =>
      ["queued", "provisioning"].includes(query.state.data?.status ?? "")
        ? 2000
        : false,
    queryFn: ({ signal }) =>
      apiClient.request(`/api/v1/onboarding/${id}`, onboardingDraftSchema, {
        signal,
      }),
  });
/** 90003 按共享幂等契约恢复首次成功结果，避免网络重试丢失仅创建时返回的凭据。 */
export async function onboardingWrite<T>(
  path: string,
  schema: Parser<T>,
  body: unknown,
  context: FormSubmissionContext,
  method: "POST" | "PATCH" = "POST",
): Promise<T> {
  try {
    return await apiClient.request(path, schema, {
      method,
      body,
      ...context,
      notify: false,
    });
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.code === 90003 &&
      error.data !== null
    ) {
      try {
        return schema.parse(error.data);
      } catch {
        /* 无完成结果时保留重复提交错误。 */
      }
    }
    if (error instanceof ApiError && !error.fields)
      useApiEvents.getState().notifyError(error.message);
    throw error;
  }
}
export const createOnboarding = (context: FormSubmissionContext) =>
  onboardingWrite("/api/v1/onboarding", onboardingDraftSchema, {}, context);
export const saveOnboarding = (
  id: string,
  input: OnboardingStep,
  context: FormSubmissionContext,
) =>
  onboardingWrite(
    `/api/v1/onboarding/${id}`,
    onboardingDraftSchema,
    onboardingStepSchema.parse(input),
    context,
    "PATCH",
  );
export const submitOnboarding = (
  row: OnboardingDraft,
  retry: boolean,
  context: FormSubmissionContext,
) =>
  onboardingWrite(
    `/api/v1/onboarding/${row.id}/${retry ? "retry" : "submit"}`,
    onboardingDraftSchema,
    { version: row.version },
    context,
  );
export const createOnboardingAdministrator = (
  id: string,
  input: OnboardingAdministrator,
  context: FormSubmissionContext,
) =>
  onboardingWrite(
    `/api/v1/onboarding/${id}/administrator`,
    onboardingAdministratorResultSchema,
    onboardingAdministratorSchema.parse(input),
    context,
  );
/** 第⑥步完成向导：导入为可选，未导入也可直接结束并记录开通完成。 */
export const completeOnboarding = (
  row: OnboardingDraft,
  context: FormSubmissionContext,
) =>
  onboardingWrite(
    `/api/v1/onboarding/${row.id}/complete`,
    onboardingDraftSchema,
    completeOnboardingSchema.parse({ version: row.version }),
    context,
  );
