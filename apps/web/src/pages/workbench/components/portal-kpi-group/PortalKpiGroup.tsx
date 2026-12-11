import { Button } from "@heroui/react";
import { KPI } from "@heroui-pro/react/kpi";
import { KPIGroup } from "@heroui-pro/react/kpi-group";
import type { ModuleCode } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { portalKpisOptions } from "../../../../shared/hooks/portal/portal-requests";
import { PortalEmptyState } from "../portal-empty-state/PortalEmptyState";
import "./PortalKpiGroup.css";

/**
 * 工作台指标卡：数值与跳转全部来自服务端真实聚合；
 * 无变化/趋势来源时不显示假数字，失败时提供重试。
 */
export function PortalKpiGroup({
  identityId,
  module,
}: {
  identityId: string;
  module: ModuleCode;
}) {
  const navigate = useNavigate();
  const query = useQuery(portalKpisOptions({ identityId, module }));
  if (query.isPending) {
    return (
      <section aria-label="工作台指标" className="portal-kpi-loading">
        <span>指标加载中…</span>
      </section>
    );
  }
  if (query.isError) {
    return (
      <section aria-label="工作台指标" className="portal-kpi-error">
        <span>指标加载失败</span>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => void query.refetch()}
        >
          重试
        </Button>
      </section>
    );
  }
  const items = query.data.items;
  if (!items.length) {
    return (
      <section aria-label="工作台指标">
        <PortalEmptyState
          symbol="—"
          title="暂无可展示指标"
          description="当前身份与模块暂无统计项。"
        />
      </section>
    );
  }
  return (
    <section aria-label="工作台指标">
      <KPIGroup className="portal-kpi-grid">
        {items.map((item) => (
          <KPI key={item.key} className="portal-kpi-card">
            <KPI.Header>
              <KPI.Title>{item.label}</KPI.Title>
            </KPI.Header>
            <KPI.Content>
              {item.href ? (
                <Button
                  variant="ghost"
                  className="portal-kpi-value-button"
                  onPress={() => navigate(item.href as string)}
                  aria-label={`${item.label} ${item.value}`}
                >
                  <span className="portal-kpi-value">{item.value}</span>
                </Button>
              ) : (
                <span className="portal-kpi-value">{item.value}</span>
              )}
            </KPI.Content>
            <KPI.Footer>
              {typeof item.changeVsLastWeek === "number" ? (
                <span className="text-xs text-[#63636b]">
                  {item.changeVsLastWeek > 0
                    ? `较上周 +${item.changeVsLastWeek}`
                    : item.changeVsLastWeek < 0
                      ? `较上周 ${item.changeVsLastWeek}`
                      : "与上周持平"}
                </span>
              ) : item.trend30d?.length ? (
                <span className="text-xs text-[#63636b]">
                  近30天：{item.trend30d.join("、")}
                </span>
              ) : (
                <span className="text-xs text-[#63636b]">当前统计</span>
              )}
            </KPI.Footer>
          </KPI>
        ))}
      </KPIGroup>
    </section>
  );
}
