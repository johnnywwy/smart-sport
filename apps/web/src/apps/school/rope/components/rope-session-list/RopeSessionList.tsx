import type { RopeSession } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import {
  type RopeSessionTarget,
  ropeSessionStatusLabel,
} from "../../rope-state";
import "./RopeSessionList.css";

export function RopeSessionList({
  onOpen,
  ...table
}: Omit<DataTableProps<RopeSession>, "config"> & {
  onOpen: (target: RopeSessionTarget) => void;
}) {
  return (
    <div className="rope-session-list">
      <DataTable
        {...table}
        config={{
          title: "跳绳场次",
          description: "查看课堂场次历史、考勤与成绩，结束后可转存体测草稿",
          searchPlaceholder: "场次标题",
          searchMaxLength: 100,
          permissions: [
            "rope:session:create",
            "rope:session:update",
            "rope:session:view",
            "rope:session:sync_score",
          ],
          filters: [
            {
              id: "status",
              label: "状态",
              options: [
                { id: "draft", label: "待准备" },
                { id: "ready", label: "已就绪" },
                { id: "running", label: "进行中" },
                { id: "paused", label: "已暂停" },
                { id: "finished", label: "已结束" },
                { id: "locked", label: "已锁定" },
              ],
            },
          ],
          actions: [
            {
              id: "secondary",
              label: "打开投屏大屏",
              permission: "rope:session:view",
              onPress: () =>
                window.open("/screen", "_blank", "noopener,noreferrer"),
            },
            {
              id: "create",
              label: "新建场次",
              permission: "rope:session:create",
              onPress: () => onOpen({ mode: "create" }),
            },
          ],
          columns: [
            {
              id: "title",
              label: "场次标题",
              required: true,
              render: (row) => row.title,
            },
            {
              id: "type",
              label: "类型",
              render: (row) =>
                row.sessionType === "practice"
                  ? "练习"
                  : row.sessionType === "test"
                    ? "测试"
                    : "比赛",
            },
            {
              id: "mode",
              label: "模式",
              render: (row) =>
                row.mode === "countdown_60"
                  ? "60 秒计时"
                  : row.mode === "countdown_120"
                    ? "120 秒计时"
                    : row.mode === "free"
                      ? "自由练"
                      : `目标 ${row.targetValue ?? ""} 次`,
            },
            {
              id: "present",
              label: "到课",
              render: (row) => `${row.presentCount}/${row.attendanceCount} 人`,
            },
            {
              id: "records",
              label: "成绩条数",
              render: (row) => `${row.recordCount} 条`,
            },
            {
              id: "status",
              label: "状态",
              render: (row) => ropeSessionStatusLabel(row.status),
            },
          ],
          rowLabel: (row) => row.title,
          rowActions: [
            {
              action: "view",
              label: "详情",
              onPress: (row) => onOpen({ mode: "detail", id: row.id }),
            },
            {
              action: "update",
              label: "编辑",
              onPress: (row) => onOpen({ mode: "update", id: row.id }),
            },
            {
              action: "sync_score",
              label: "转存草稿",
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "sync", id: row.id }),
            },
          ],
        }}
      />
    </div>
  );
}
