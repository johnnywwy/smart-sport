import { Button, Spinner } from "@heroui/react";
import type { AuditLog } from "@smart-sport/contracts";
import { auditActionName, auditTime } from "../../audit-labels";
import type { AuditScope } from "../../audit-state";
import { useAuditTarget } from "../../hooks/use-audits";
import { AuditChanges } from "../audit-changes/AuditChanges";
import "./AuditTargetHistory.css";

/** 同一对象在当前操作范围内的全部审计记录，按时间正序展示；当前记录高亮。 */
export function AuditTargetHistory({
  identityId,
  scope,
  currentId,
  targetType,
  targetId,
}: {
  identityId: string;
  scope: AuditScope;
  currentId: string;
  targetType: string | null;
  targetId: string | null;
}) {
  const query = useAuditTarget(identityId, scope, targetType, targetId);
  if (query.isPending)
    return (
      <div className="audit-target-history-state">
        <Spinner size="sm" />
        <span>正在加载变更历史…</span>
      </div>
    );
  if (query.isError)
    return (
      <div className="audit-target-history-state">
        <span>变更历史加载失败，请重试。</span>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => void query.refetch()}
        >
          重试
        </Button>
      </div>
    );
  const items: AuditLog[] = query.data?.items ?? [];
  if (!items.length)
    return (
      <p className="audit-target-history-empty">
        此对象暂无其他变更记录，本次记录已在“本次变更”页签中展示。
      </p>
    );
  return (
    <ol className="audit-target-history-list">
      {items.map((item) => (
        <li
          key={item.id}
          className={item.id === currentId ? "is-current" : undefined}
        >
          <div className="audit-target-history-head">
            <span>{auditActionName(item.action)}</span>
            <span>{item.operatorName ?? "原账号"}</span>
            <time>{auditTime(item.createdAt)}</time>
            {item.id === currentId && <em>本次记录</em>}
          </div>
          <AuditChanges changes={item.changes} />
        </li>
      ))}
    </ol>
  );
}
