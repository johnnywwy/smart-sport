import { auditLogListSchema } from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import { type AuditScope, auditQueryString } from "../audit-state";
export const auditOptions = (
  identityId: string,
  scope: AuditScope,
  query: TableQuery,
) =>
  queryOptions({
    queryKey: [identityId, "audit-logs", scope, auditQueryString(scope, query)],
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/audit-logs?${auditQueryString(scope, query)}`,
        auditLogListSchema,
        { signal, notify: false },
      ),
  });

/** 详情页“变更历史”页签：同一对象的全部审计记录，沿用平台/组织范围边界。 */
export const auditTargetOptions = (
  identityId: string,
  scope: AuditScope,
  targetType: string,
  targetId: string,
) =>
  auditOptions(identityId, scope, {
    page: 1,
    pageSize: 100,
    keyword: "",
    filters: { targetType, targetId },
    deleted: false,
    sort: { column: "createdAt", direction: "ascending" },
  });
