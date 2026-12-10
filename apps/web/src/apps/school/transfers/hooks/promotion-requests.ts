import {
  type PromotionTransfer,
  type PromotionTransferConfirm,
  type PromotionTransferListQuery,
  type PromotionTransferReject,
  promotionTransferCancelSchema,
  promotionTransferConfirmSchema,
  promotionTransferListQuerySchema,
  promotionTransferListSchema,
  promotionTransferRejectSchema,
  promotionTransferSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { ApiError } from "../../../../shared/api/api-error";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import type { TransferScope } from "./transfers-requests";

const defaults = { staleTime: 15_000, retry: false } as const;
const basePath = (scope: TransferScope, id?: string) =>
  `/api/v1/schools/${scope.schoolId}/promotion-transfers${id ? `/${id}` : ""}`;

export const promotionKey = (scope: TransferScope) =>
  ["school-promotions", scope.identityId, scope.schoolId] as const;

function queryString(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

function listInput(query: TableQuery): PromotionTransferListQuery {
  const direction = query.filters.direction;
  const status = query.filters.status;
  return promotionTransferListQuerySchema.parse({
    page: query.page,
    pageSize: query.pageSize,
    ...(direction === "in" || direction === "out" ? { direction } : {}),
    ...(status ? { status } : {}),
  });
}

export function promotionListOptions(scope: TransferScope, query: TableQuery) {
  return queryOptions({
    ...defaults,
    queryKey: [...promotionKey(scope), "list", listInput(query)],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}?${queryString(listInput(query))}`,
        promotionTransferListSchema,
        { signal, notify: false },
      ),
  });
}

/** 单条详情没有独立接口；按方向=all 拉取首页后按 id 命中，用于等待确认时刷新状态。 */
export function promotionDetailOptions(scope: TransferScope, id: string) {
  const input = promotionTransferListQuerySchema.parse({
    page: 1,
    pageSize: 100,
  });
  return queryOptions({
    ...defaults,
    queryKey: [...promotionKey(scope), "detail", id],
    queryFn: async ({ signal }): Promise<PromotionTransfer> => {
      const data = await apiClient.request(
        `${basePath(scope)}?${queryString(input)}`,
        promotionTransferListSchema,
        { signal, notify: false },
      );
      const found = data.items.find((item) => item.id === id);
      if (!found) throw new ApiError(404, 90004, "该升学转入已不存在");
      return found;
    },
  });
}

export function confirmPromotion(
  scope: TransferScope,
  id: string,
  input: PromotionTransferConfirm,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${basePath(scope, id)}/confirm`,
    promotionTransferSchema,
    {
      method: "POST",
      body: promotionTransferConfirmSchema.parse(input),
      ...context,
    },
  );
}

export function rejectPromotion(
  scope: TransferScope,
  id: string,
  input: PromotionTransferReject,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${basePath(scope, id)}/reject`,
    promotionTransferSchema,
    {
      method: "POST",
      body: promotionTransferRejectSchema.parse(input),
      ...context,
    },
  );
}

export function cancelPromotion(
  scope: TransferScope,
  id: string,
  input: { version: number },
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${basePath(scope, id)}/cancel`,
    promotionTransferSchema,
    {
      method: "POST",
      body: promotionTransferCancelSchema.parse(input),
      ...context,
    },
  );
}

export async function refreshPromotions(
  client: QueryClient,
  scope: TransferScope,
) {
  await client.invalidateQueries({ queryKey: promotionKey(scope) });
}
