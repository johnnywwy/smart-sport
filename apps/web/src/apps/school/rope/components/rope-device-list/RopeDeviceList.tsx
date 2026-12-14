import type { RopeBox, RopeDevice } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import { type RopeDeviceTarget, ropeDeviceStatusLabel } from "../../rope-state";
import "./RopeDeviceList.css";

export function RopeDeviceList({
  title = "跳绳设备台账",
  boxes,
  onOpen,
  ...table
}: Omit<DataTableProps<RopeDevice>, "config"> & {
  title?: string;
  boxes: readonly RopeBox[];
  onOpen: (target: RopeDeviceTarget) => void;
}) {
  const boxName = (boxId: string | null) =>
    boxes.find((b) => b.id === boxId)?.name ?? "未入箱";
  return (
    <div className="rope-device-list">
      <DataTable
        {...table}
        config={{
          title,
          description: "硬件绳与手机模拟绳统一台账，故障状态在此维护",
          searchPlaceholder: "设备序列号或二维码",
          searchMaxLength: 100,
          permissions: [
            "rope:device:create",
            "rope:device:update",
            "rope:device:delete",
            "rope:device:bind",
            "rope:device:view",
          ],
          filters: [
            {
              id: "status",
              label: "状态",
              options: [
                { id: "idle", label: "空闲" },
                { id: "in_use", label: "使用中" },
                { id: "low_battery", label: "电量低" },
                { id: "offline", label: "离线" },
                { id: "maintenance", label: "故障报修" },
              ],
            },
            {
              id: "ownership",
              label: "归属",
              options: [
                { id: "school_pool", label: "学校公用" },
                { id: "personal", label: "学生个人" },
              ],
            },
            {
              id: "dockStatus",
              label: "入箱",
              options: [
                { id: "docked", label: "已回箱" },
                { id: "undocked", label: "未回箱" },
              ],
            },
          ],
          actions: [
            {
              id: "create",
              label: "登记跳绳",
              permission: "rope:device:create",
              onPress: () => onOpen({ mode: "create-device" }),
            },
          ],
          columns: [
            {
              id: "deviceSn",
              label: "设备序列号",
              required: true,
              render: (row) => row.deviceSn,
            },
            {
              id: "box",
              label: "所在箱",
              render: (row) =>
                `${boxName(row.boxId)}${row.slotNo ? ` · ${row.slotNo} 号槽` : ""}`,
            },
            {
              id: "kind",
              label: "类型",
              render: (row) =>
                row.deviceKind === "hardware" ? "硬件跳绳" : "手机模拟",
            },
            {
              id: "ownership",
              label: "归属",
              render: (row) =>
                row.ownership === "school_pool"
                  ? "学校公用"
                  : row.ownerStudentName
                    ? `个人 · ${row.ownerStudentName}`
                    : "学生个人",
            },
            {
              id: "status",
              label: "状态",
              render: (row) => ropeDeviceStatusLabel(row.status),
            },
            {
              id: "dockStatus",
              label: "回箱",
              render: (row) =>
                row.dockStatus === "docked" ? "已回箱" : "未回箱",
            },
            {
              id: "battery",
              label: "电量",
              render: (row) => (row.battery == null ? "—" : `${row.battery}%`),
            },
          ],
          rowLabel: (row) => row.deviceSn,
          rowActions: [
            {
              action: "update",
              label: "编辑",
              onPress: (row) => onOpen({ mode: "update-device", id: row.id }),
            },
            {
              action: "bind",
              label: "个人绑定",
              onPress: (row) => onOpen({ mode: "bind-device", id: row.id }),
            },
            {
              action: "unbind",
              label: "解绑",
              onPress: (row) => onOpen({ mode: "unbind-device", id: row.id }),
            },
            {
              action: "dock",
              label: "回箱",
              onPress: (row) => onOpen({ mode: "dock-device", id: row.id }),
            },
            {
              action: "view",
              label: "二维码",
              onPress: (row) => onOpen({ mode: "qr-device", id: row.id }),
            },
            {
              action: "delete",
              label: "删除",
              danger: true,
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "delete-device", id: row.id }),
            },
          ],
        }}
      />
    </div>
  );
}
