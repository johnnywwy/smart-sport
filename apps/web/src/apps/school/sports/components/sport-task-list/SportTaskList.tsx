import type { SportTaskListItem } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import {
  formatShanghaiDateTime,
  type SportTaskTarget,
  sportTaskStatusLabel,
} from "../../sport-state";
import "./SportTaskList.css";

export function SportTaskList({
  onOpen,
  ...table
}: Omit<DataTableProps<SportTaskListItem>, "config"> & {
  onOpen: (target: SportTaskTarget) => void;
}) {
  return (
    <div className="sport-task-list">
      <DataTable
        {...table}
        config={{
          title: "运动任务",
          description: "查看本人布置的运动任务与各班完成进度",
          searchPlaceholder: "项目名称",
          searchMaxLength: 100,
          permissions: ["school:sport-task:create"],
          filters: [
            {
              id: "status",
              label: "状态",
              options: [
                { id: "active", label: "进行中" },
                { id: "closed", label: "已关闭" },
              ],
            },
          ],
          actions: [
            {
              id: "create",
              label: "布置任务",
              permission: "school:sport-task:create",
              onPress: () => onOpen({ mode: "create" }),
            },
          ],
          columns: [
            {
              id: "sportItemName",
              label: "运动项目",
              required: true,
              render: (row) => row.sportItemName,
            },
            {
              id: "requirement",
              label: "要求",
              render: (row) =>
                `${row.requirementValue}${row.requirementType === "duration" ? "秒" : "次"}${row.label ? ` · ${row.label}` : ""}`,
            },
            {
              id: "deliveries",
              label: "下发班级",
              render: (row) =>
                row.deliveries.map((d) => d.className).join("、") || "—",
            },
            {
              id: "progress",
              label: "已完成",
              render: (row) => {
                const done = row.deliveries.reduce(
                  (s, d) => s + d.completedCount,
                  0,
                );
                const expected = row.deliveries.reduce(
                  (s, d) => s + d.expectedCount,
                  0,
                );
                return `${done}/${expected} 人`;
              },
            },
            {
              id: "deadline",
              label: "截止时间",
              render: (row) => formatShanghaiDateTime(row.deadline),
            },
            {
              id: "status",
              label: "状态",
              render: (row) => sportTaskStatusLabel(row.status),
            },
          ],
          rowLabel: (row) => row.sportItemName,
          rowActions: [
            {
              action: "update",
              label: "进度",
              onPress: (row) => onOpen({ mode: "detail", id: row.id }),
            },
            {
              action: "update",
              label: "编辑",
              onPress: (row) => onOpen({ mode: "update", id: row.id }),
            },
            {
              action: "delete",
              label: "删除",
              danger: true,
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "delete", id: row.id }),
            },
          ],
        }}
      />
    </div>
  );
}
