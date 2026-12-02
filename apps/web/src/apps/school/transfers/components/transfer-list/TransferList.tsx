import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import {
  formatTransferDate,
  type TransferRow,
  type TransferTarget,
  transferDirectionFilters,
  transferDirectionLabel,
  transferStatusFilters,
  transferStatusLabel,
} from "../../transfers-state";
import "./TransferList.css";

/** 已处理或已结束的申请没有动作，额外挂上只读“查看”，与设计稿一致。 */
function toRows(items: readonly TransferRow[]): TransferRow[] {
  return items.map((item) => ({
    ...item,
    allowedActions:
      item.allowedActions.length > 0 ? item.allowedActions : ["view"],
  }));
}

export function TransferList({
  canCreate,
  onCreate,
  onOpen,
  ...table
}: Omit<DataTableProps<TransferRow>, "config"> & {
  canCreate: boolean;
  onCreate: () => void;
  onOpen: (target: TransferTarget) => void;
}) {
  return (
    <div className="transfer-list">
      <DataTable
        {...table}
        data={{ ...table.data, items: toRows(table.data.items) }}
        config={{
          title: "转学管理",
          description:
            "目标学校发起转入，原学校同意或拒绝；处理完成前申请只读。",
          searchable: false,
          permissions: [
            "school:transfer:view",
            ...(canCreate ? ["school:transfer:create" as const] : []),
          ],
          filters: [
            {
              id: "direction",
              label: "方向",
              options: transferDirectionFilters,
            },
            {
              id: "status",
              label: "状态",
              options: transferStatusFilters,
            },
          ],
          actions: canCreate
            ? [
                {
                  id: "create" as const,
                  label: "发起转入",
                  permission: "school:transfer:create" as const,
                  onPress: onCreate,
                },
              ]
            : [],
          columns: [
            {
              id: "no",
              label: "申请编号",
              required: true,
              render: (row) => row.no,
            },
            {
              id: "student",
              label: "学生",
              render: (row) => row.studentName,
            },
            {
              id: "direction",
              label: "方向",
              render: (row) => transferDirectionLabel(row.direction),
            },
            {
              id: "peer",
              label: "对方学校",
              render: (row) =>
                row.direction === "in" ? row.fromSchoolName : row.toSchoolName,
            },
            {
              id: "status",
              label: "状态",
              render: (row) => transferStatusLabel(row),
            },
            {
              id: "createdAt",
              label: "发起时间",
              render: (row) => formatTransferDate(row.createdAt),
            },
          ],
          rowLabel: (row) => row.no,
          rowActions: [
            {
              action: "approve",
              label: "同意",
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "approve", row }),
            },
            {
              action: "reject",
              label: "拒绝",
              danger: true,
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "reject", row }),
            },
            {
              action: "cancel",
              label: "撤回",
              danger: true,
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "cancel", row }),
            },
            {
              action: "view",
              label: "查看",
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "view", row }),
            },
          ],
        }}
      />
    </div>
  );
}
