import type { RopeBox } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import type { RopeDeviceTarget } from "../../rope-state";
import "./RopeBoxList.css";

export function RopeBoxList({
  onOpen,
  ...table
}: Omit<DataTableProps<RopeBox>, "config"> & {
  onOpen: (target: RopeDeviceTarget) => void;
}) {
  return (
    <div className="rope-box-list">
      <DataTable
        {...table}
        config={{
          title: "充电箱",
          description: "登记充电箱与槽位，回箱自动解绑领用租约",
          searchPlaceholder: "箱编号或名称",
          searchMaxLength: 100,
          permissions: ["rope:device:create", "rope:device:update"],
          actions: [
            {
              id: "create",
              label: "登记充电箱",
              permission: "rope:device:create",
              onPress: () => onOpen({ mode: "create-box" }),
            },
          ],
          columns: [
            {
              id: "name",
              label: "名称",
              required: true,
              render: (row) => row.name,
            },
            {
              id: "boxCode",
              label: "箱编号",
              render: (row) => row.boxCode,
            },
            {
              id: "location",
              label: "存放地点",
              render: (row) => row.location ?? "—",
            },
            {
              id: "capacity",
              label: "容量",
              render: (row) => `${row.capacity} 槽`,
            },
          ],
          rowLabel: (row) => row.name,
          rowActions: [
            {
              action: "update",
              label: "编辑",
              onPress: (row) => onOpen({ mode: "update-box", id: row.id }),
            },
          ],
        }}
      />
    </div>
  );
}
