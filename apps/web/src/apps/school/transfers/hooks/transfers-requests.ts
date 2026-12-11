import {
  administrativeClassListSchema,
  type ClassCalendarQuery,
  classCalendarQuerySchema,
  studentCapabilitiesSchema,
  studentCheckInputSchema,
  studentCheckResultSchema,
  type Transfer,
  type TransferApprove,
  type TransferCancel,
  type TransferCapabilities,
  type TransferCreate,
  type TransferReject,
  type TransferStatus,
  transferApproveSchema,
  transferCancelSchema,
  transferCapabilitiesSchema,
  transferCreateSchema,
  transferListQuerySchema,
  transferListSchema,
  transferRejectSchema,
  transferSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { ApiError } from "../../../../shared/api/api-error";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export type TransferScope = {
  identityId: string;
  schoolId: string;
  period: ClassCalendarQuery;
};

export type TransferFilterOption = { id: string; label: string };

export const initialTransferQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: { direction: "all" },
  deleted: false,
});

const defaults = { staleTime: 15_000, retry: false } as const;
const basePath = (scope: TransferScope, id?: string) =>
  `/api/v1/schools/${scope.schoolId}/transfers${id ? `/${id}` : ""}`;

export const transferKey = (scope: TransferScope) =>
  ["school-transfers", scope.identityId, scope.schoolId] as const;

function queryString(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

function listInput(query: TableQuery) {
  const direction = query.filters.direction;
  const status = query.filters.status;
  return transferListQuerySchema.parse({
    page: query.page,
    pageSize: query.pageSize,
    ...(direction === "in" || direction === "out" ? { direction } : {}),
    ...(status ? { status: status as TransferStatus } : {}),
  });
}

export function transferListOptions(scope: TransferScope, query: TableQuery) {
  return queryOptions({
    ...defaults,
    queryKey: [...transferKey(scope), "list", listInput(query)],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}?${queryString(listInput(query))}`,
        transferListSchema,
        {
          signal,
          notify: false,
        },
      ),
  });
}

export function transferCapabilitiesOptions(scope: TransferScope) {
  return queryOptions({
    ...defaults,
    queryKey: [...transferKey(scope), "options"],
    queryFn: ({ signal }): Promise<TransferCapabilities> =>
      apiClient.request(
        `${basePath(scope)}/options`,
        transferCapabilitiesSchema,
        {
          signal,
          notify: false,
        },
      ),
  });
}

/** 单条详情没有独立接口；按方向=all 拉取首页后按 id 命中，用于等待确认时刷新状态。 */
export function transferDetailOptions(scope: TransferScope, id: string) {
  const input = transferListQuerySchema.parse({ page: 1, pageSize: 100 });
  return queryOptions({
    ...defaults,
    queryKey: [...transferKey(scope), "detail", id],
    queryFn: async ({ signal }): Promise<Transfer> => {
      const data = await apiClient.request(
        `${basePath(scope)}?${queryString(input)}`,
        transferListSchema,
        { signal, notify: false },
      );
      const found = data.items.find((item) => item.id === id);
      if (!found) throw new ApiError(404, 90004, "该转学申请已不存在");
      return found;
    },
  });
}

export function transferClassOptions(scope: TransferScope) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    staleTime: 60_000,
    queryKey: [...transferKey(scope), "class-options", input],
    queryFn: async ({ signal }): Promise<TransferFilterOption[]> => {
      try {
        const data = await apiClient.request(
          `/api/v1/schools/${scope.schoolId}/classes?${queryString({
            ...input,
            page: 1,
            pageSize: 200,
          })}`,
          administrativeClassListSchema,
          { signal, notify: false },
        );
        return data.items.map((item) => ({
          id: item.id,
          label: item.displayName,
        }));
      } catch (error) {
        if (error instanceof ApiError && [403, 404].includes(error.status))
          return [];
        throw error;
      }
    },
  });
}

const fallbackDocumentTypes = [{ value: "resident_id", label: "居民身份证" }];

/** 证件类型取自真实字典；缺少档案查看权限时退回居民身份证，不阻断转学。 */
export function transferDocumentTypesOptions(scope: TransferScope) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    staleTime: 300_000,
    queryKey: [...transferKey(scope), "document-types", input],
    queryFn: async ({
      signal,
    }): Promise<{ value: string; label: string }[]> => {
      try {
        const data = await apiClient.request(
          `/api/v1/schools/${scope.schoolId}/students/options?${queryString(input)}`,
          studentCapabilitiesSchema,
          { signal, notify: false },
        );
        return data.documentTypes.length > 0
          ? data.documentTypes
          : fallbackDocumentTypes;
      } catch (error) {
        if (error instanceof ApiError && [403, 404].includes(error.status))
          return fallbackDocumentTypes;
        throw error;
      }
    },
  });
}

export const checkTransferStudent = (
  scope: TransferScope,
  input: { idType: string; idNo: string },
  signal?: AbortSignal,
) =>
  apiClient.request(
    `/api/v1/schools/${scope.schoolId}/students/check`,
    studentCheckResultSchema,
    {
      method: "POST",
      body: studentCheckInputSchema.parse(input),
      ...(signal ? { signal } : {}),
      notify: false,
    },
  );

export function createTransfer(
  scope: TransferScope,
  input: TransferCreate,
  context: FormSubmissionContext,
) {
  return apiClient.request(basePath(scope), transferSchema, {
    method: "POST",
    body: transferCreateSchema.parse(input),
    ...context,
  });
}

export function approveTransfer(
  scope: TransferScope,
  id: string,
  input: TransferApprove,
  context: FormSubmissionContext,
) {
  return apiClient.request(`${basePath(scope, id)}/approve`, transferSchema, {
    method: "POST",
    body: transferApproveSchema.parse(input),
    ...context,
  });
}

export function rejectTransfer(
  scope: TransferScope,
  id: string,
  input: TransferReject,
  context: FormSubmissionContext,
) {
  return apiClient.request(`${basePath(scope, id)}/reject`, transferSchema, {
    method: "POST",
    body: transferRejectSchema.parse(input),
    ...context,
  });
}

export function cancelTransfer(
  scope: TransferScope,
  id: string,
  input: TransferCancel,
  context: FormSubmissionContext,
) {
  return apiClient.request(`${basePath(scope, id)}/cancel`, transferSchema, {
    method: "POST",
    body: transferCancelSchema.parse(input),
    ...context,
  });
}

export async function refreshTransfers(
  client: QueryClient,
  scope: TransferScope,
) {
  await client.invalidateQueries({
    queryKey: transferKey(scope),
    refetchType: "none",
  });
  await client.invalidateQueries({ queryKey: [...transferKey(scope), "list"] });
}
