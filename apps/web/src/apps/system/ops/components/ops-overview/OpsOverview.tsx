import { Spinner } from "@heroui/react";
import type { OpsOverview as OpsOverviewData } from "@smart-sport/contracts";
import { opsAttentionTotal } from "../../ops-state";
import "./OpsOverview.css";

export function OpsOverview({
  data,
  loading,
  error,
}: {
  data: OpsOverviewData | undefined;
  loading: boolean;
  error: boolean;
}) {
  if (loading)
    return (
      <section className="ops-overview" role="status">
        <Spinner size="sm" />
        <p>正在加载运维概览…</p>
      </section>
    );
  if (error || !data)
    return (
      <section className="ops-overview" role="alert">
        <p>运维概览加载失败，请刷新页面重试。</p>
      </section>
    );
  const cards = [
    { label: "队列死信", value: data.queueFailedCount },
    { label: "待处理学校库", value: data.tenantAttentionCount },
    { label: "失败任务", value: data.failedTaskCount },
  ];
  return (
    <section className="ops-overview" aria-label="运维概览">
      <div className="ops-overview-cards">
        {cards.map((card) => (
          <div key={card.label} className="ops-overview-card">
            <span className="ops-overview-value">{card.value}</span>
            <span className="ops-overview-label">{card.label}</span>
          </div>
        ))}
      </div>
      <p className="ops-overview-total">
        共 {opsAttentionTotal(data)} 条需要处理
      </p>
    </section>
  );
}
