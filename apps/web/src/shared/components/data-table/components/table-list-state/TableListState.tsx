import { Button, Spinner } from "@heroui/react";
import { ListEmptyState } from "../../../list-empty-state/ListEmptyState";
import "./TableListState.css";

export function TableListState({
  loading,
  error,
  onRetry,
  filtered = false,
}: {
  loading?: boolean | undefined;
  error?: boolean | undefined;
  onRetry?: (() => void) | undefined;
  /** 当前查询带关键字或筛选条件，空状态据此区分「筛选无结果」。 */
  filtered?: boolean;
}) {
  return (
    <div
      className="data-table-state"
      role={error ? "alert" : "status"}
      aria-live="polite"
    >
      {loading ? (
        <>
          <Spinner size="sm" />
          <span>正在加载…</span>
        </>
      ) : error ? (
        <>
          <span>加载失败，请重试</span>
          {onRetry && (
            <Button variant="secondary" size="sm" onPress={onRetry}>
              重新加载
            </Button>
          )}
        </>
      ) : (
        <ListEmptyState filtered={filtered} />
      )}
    </div>
  );
}
