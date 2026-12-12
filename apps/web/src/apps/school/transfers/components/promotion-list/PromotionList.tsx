import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import {
  type PromotionRow,
  type PromotionTarget,
  promotionDirectionFilters,
  promotionDirectionLabel,
  promotionStatusFilters,
  promotionStatusLabel,
} from "../../promotion-state";
import "./PromotionList.css";

function toRows(items: readonly PromotionRow[]): PromotionRow[] {
  return items.map((item) => ({
    ...item,
    allowedActions:
      item.allowedActions.length > 0 ? item.allowedActions : ["view"],
  }));
}

/**
 * 毕业升学转入列表：原学校升级生成、目标学校确认接收。
 * 与转学列表同页展示，方向相反，确认时由目标校选班填学号。
 */
export function PromotionList({
  onOpen,
  ...table
}: Omit<DataTableProps<PromotionRow>, "config"> & {
  onOpen: (target: PromotionTarget) => void;
}) {
  return (
    <div className="promotion-list">
      <DataTable
        {...table}
        data={{ ...table.data, items: toRows(table.data.items) }}
        config={{
          title: "毕业升学转入",
          hideTitle: true,
          description:
            "原学校升级时送出，目标学校确认选班建档；未被确认前原学校可撤回。",
          searchable: false,
          permissions: ["school:transfer:view"],
          filters: [
            {
              id: "direction",
              label: "方向",
              options: promotionDirectionFilters,
            },
            {
              id: "status",
              label: "状态",
              options: promotionStatusFilters,
            },
          ],
          actions: [],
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
              render: (row) => promotionDirectionLabel(row.direction),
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
              render: (row) => promotionStatusLabel(row),
            },
          ],
          rowLabel: (row) => row.no,
          rowActions: [
            {
              action: "confirm",
              label: "确认接收",
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "confirm", row }),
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
