import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import {
  type AgentGrantOverviewRow,
  agentGrantOverviewPermissionSummary,
  agentGrantOverviewStatusFilters,
  agentGrantOverviewStatusLabel,
  formatShanghaiDate,
  formatShanghaiDateTime,
} from "../../agent-grant-overview-state";
import "./AgentGrantOverviewList.css";

/**
 * 平台只读总览：增改收回留在学校侧，这里不渲染任何写操作。
 * 导出动作虽由能力接口单独返回，但平台级导出任务尚未接入前不显示假按钮。
 */
export function AgentGrantOverviewList({
  canExport: _canExport,
  ...table
}: Omit<DataTableProps<AgentGrantOverviewRow>, "config"> & {
  canExport: boolean;
}) {
  void _canExport;
  return (
    <div className="agent-grant-overview-list">
      <DataTable
        {...table}
        config={{
          title: "代理商授权总览",
          description:
            "汇总各校授予代理商的权限与有效期；具体授权和收回请回到学校处理。列表只包含您负责范围内的学校。",
          searchable: true,
          searchPlaceholder: "搜索学校或代理商名称",
          permissions: ["platform:grant:view"],
          filters: [
            {
              id: "status",
              label: "状态",
              options: agentGrantOverviewStatusFilters,
            },
          ],
          columns: [
            {
              id: "school",
              label: "学校",
              required: true,
              render: (row) => row.schoolName,
            },
            {
              id: "agent",
              label: "代理商",
              render: (row) => row.agentName,
            },
            {
              id: "permissions",
              label: "可以做的事",
              render: (row) =>
                agentGrantOverviewPermissionSummary(row.permissions),
            },
            {
              id: "validFrom",
              label: "生效时间",
              render: (row) => formatShanghaiDateTime(row.validFrom),
            },
            {
              id: "validTo",
              label: "有效期至",
              render: (row) => `至 ${formatShanghaiDate(row.validTo)}`,
            },
            {
              id: "status",
              label: "状态",
              render: (row) => (
                <span
                  className="agent-grant-overview-status"
                  data-status={row.status}
                >
                  {agentGrantOverviewStatusLabel(row.status)}
                </span>
              ),
            },
            {
              id: "revokeReason",
              label: "收回原因",
              render: (row) => row.revokeReason ?? "—",
            },
          ],
          rowLabel: (row) => `${row.schoolName} · ${row.agentName}`,
        }}
      />
      <p className="agent-grant-overview-note">
        平台导出任务接入后将在这里提供导出入口；当前不提供无效按钮。
      </p>
    </div>
  );
}
