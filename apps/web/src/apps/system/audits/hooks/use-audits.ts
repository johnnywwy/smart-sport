import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { AuditScope } from "../audit-state";
import { auditOptions, auditTargetOptions } from "./audit-requests";
export function useAudits(
  identityId: string,
  scope: AuditScope,
  query: TableQuery,
) {
  return useQuery(auditOptions(identityId, scope, query));
}
export function useAuditTarget(
  identityId: string,
  scope: AuditScope,
  targetType: string | null,
  targetId: string | null,
) {
  return useQuery({
    ...auditTargetOptions(identityId, scope, targetType ?? "", targetId ?? ""),
    enabled: Boolean(targetType && targetId),
  });
}
