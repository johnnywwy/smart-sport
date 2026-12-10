import { Button, Spinner } from "@heroui/react";
import type { OpsQueueFailure, OpsQueueFailures } from "@smart-sport/contracts";
import { useState } from "react";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import "../ops-section.css";

export function QueueFailures({
  identityId,
  data,
  loading,
  error,
  canUpdate,
  onRetryItem,
  onRefresh,
}: {
  identityId: string;
  data: OpsQueueFailures | undefined;
  loading: boolean;
  error: boolean;
  canUpdate: boolean;
  onRetryItem: (
    datasource: string,
    id: string,
    context: FormSubmissionContext,
  ) => Promise<unknown>;
  onRefresh: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function retry(item: OpsQueueFailure) {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await onRetryItem(item.datasource, item.id, {
        idempotencyKey: `${identityId}:ops-queue-retry:${item.id}`,
        signal: new AbortController().signal,
      });
    } catch {
      // 统一错误提示已展示，列表由外层刷新。
    } finally {
      setBusyId(null);
    }
  }

  if (loading)
    return (
      <section className="ops-section" role="status">
        <h2>队列死信</h2>
        <div className="ops-section-state">
          <Spinner size="sm" />
          <p>正在加载队列死信…</p>
        </div>
      </section>
    );
  if (error || !data)
    return (
      <section className="ops-section" role="alert">
        <h2>队列死信</h2>
        <div className="ops-section-state">
          <p>队列死信加载失败。</p>
          <Button size="sm" variant="secondary" onPress={onRefresh}>
            重新加载
          </Button>
        </div>
      </section>
    );

  return (
    <section className="ops-section">
      <header className="ops-section-header">
        <h2>队列死信</h2>
        <span className="ops-section-meta">
          数据源：{data.sources.join("、") || "无"}
        </span>
      </header>
      {data.items.length === 0 ? (
        <p className="ops-section-empty">当前没有投递失败并进入死信的事件。</p>
      ) : (
        <ul className="ops-section-list">
          {data.items.map((item) => (
            <li key={`${item.datasource}:${item.id}`}>
              <div>
                <strong>{item.topic}</strong>
                <p>
                  数据源 {item.datasource} · 已重试 {item.attempts} 次 ·{" "}
                  {new Date(item.updatedAt).toLocaleString("zh-CN", {
                    timeZone: "Asia/Shanghai",
                  })}
                </p>
              </div>
              {canUpdate && (
                <Button
                  size="sm"
                  variant="secondary"
                  isDisabled={busyId === item.id}
                  onPress={() => void retry(item)}
                >
                  {busyId === item.id ? "重置中…" : "重新投递"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
