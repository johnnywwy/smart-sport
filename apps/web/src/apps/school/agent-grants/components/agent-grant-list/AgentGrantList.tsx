import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import {
  type AgentGrantRow,
  type AgentGrantTarget,
  agentGrantPermissionSummary,
  agentGrantStatusFilters,
  agentGrantStatusLabel,
  formatShanghaiDate,
} from "../../agent-grant-state";
import "./AgentGrantList.css";

/** 已收回的授权不再给调整与收回，改为“重新授权”，与设计稿一致。 */
function toRows(
  items: readonly AgentGrantRow[],
  canCreate: boolean,
): AgentGrantRow[] {
  return items.map((item) => ({
    ...item,
    allowedActions:
      item.allowedActions.length > 0
        ? item.allowedActions
        : canCreate
          ? ["recreate"]
          : [],
  }));
}

export function AgentGrantList({
  canCreate,
  onCreate,
  onOpen,
  ...table
}: Omit<DataTableProps<AgentGrantRow>, "config"> & {
  canCreate: boolean;
  /** 传入行时为“重新授权”，流程带出上一次的授权内容。 */
  onCreate: (prefill?: AgentGrantRow) => void;
  onOpen: (target: AgentGrantTarget) => void;
}) {
  return (
    <div className="agent-grant-list">
      <DataTable
        {...table}
        data={{ ...table.data, items: toRows(table.data.items, canCreate) }}
        config={{
          title: "代理商授权",
          description: "数据属于学校。授权后代理商才能协助操作，可以随时收回。",
          searchable: false,
          permissions: [
            "school:agent-grant:view",
            ...(canCreate ? ["school:agent-grant:create" as const] : []),
          ],
          filters: [
            {
              id: "status",
              label: "状态",
              options: agentGrantStatusFilters,
            },
          ],
          actions: canCreate
            ? [
                {
                  id: "create" as const,
                  label: "授权代理商",
                  permission: "school:agent-grant:create" as const,
                  onPress: () => onCreate(),
                },
              ]
            : [],
          columns: [
            {
              id: "agent",
              label: "代理商",
              required: true,
              render: (row) => row.agentName,
            },
            {
              id: "permissions",
              label: "可以做的事",
              render: (row) => agentGrantPermissionSummary(row.permissions),
            },
            {
              id: "validTo",
              label: "有效期",
              render: (row) => `至 ${formatShanghaiDate(row.validTo)}`,
            },
            {
              id: "status",
              label: "状态",
              render: (row) => agentGrantStatusLabel(row.status),
            },
          ],
          rowLabel: (row) => row.agentName,
          rowActions: [
            {
              action: "update",
              label: "调整",
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "update", row }),
            },
            {
              action: "revoke",
              label: "收回",
              danger: true,
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "revoke", row }),
            },
            {
              action: "recreate",
              label: "重新授权",
              opensDialog: true,
              onPress: (row) => onCreate(row),
            },
          ],
        }}
      />
    </div>
  );
}
