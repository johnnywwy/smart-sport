import { Button, Spinner } from "@heroui/react";
import type { OpsFailedTasks } from "@smart-sport/contracts";
import "../ops-section.css";

export function FailedTasks({
  data,
  loading,
  error,
  onRefresh,
}: {
  data: OpsFailedTasks | undefined;
  loading: boolean;
  error: boolean;
  onRefresh: () => void;
}) {
  if (loading)
    return (
      <section className="ops-section" role="status">
        <h2>失败任务</h2>
        <div className="ops-section-state">
          <Spinner size="sm" />
          <p>正在加载失败任务…</p>
        </div>
      </section>
    );
  if (error || !data)
    return (
      <section className="ops-section" role="alert">
        <h2>失败任务</h2>
        <div className="ops-section-state">
          <p>失败任务加载失败。</p>
          <Button size="sm" variant="secondary" onPress={onRefresh}>
            重新加载
          </Button>
        </div>
      </section>
    );

  return (
    <section className="ops-section">
      <header className="ops-section-header">
        <h2>失败任务</h2>
        <span className="ops-section-meta">任务本体请在任务中心处理</span>
      </header>
      {data.items.length === 0 ? (
        <p className="ops-section-empty">当前没有执行失败的任务。</p>
      ) : (
        <ul className="ops-section-list">
          {data.items.map((item) => (
            <li key={item.id}>
              <div>
                <strong>
                  {item.no} · {item.type}
                </strong>
                <p>
                  {item.status}
                  {item.error ? ` · ${item.error}` : ""} ·{" "}
                  {new Date(item.updatedAt).toLocaleString("zh-CN", {
                    timeZone: "Asia/Shanghai",
                  })}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
