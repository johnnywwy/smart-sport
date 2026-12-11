import type { TeachingClass } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import {
  type TeachingClassTarget,
  teachingClassStatusLabel,
} from "../../teaching-class-state";
import "./TeachingClassList.css";

export function TeachingClassList({
  canCreate,
  canImport,
  canExport,
  onOpen,
  onManageStudents,
  onRestore,
  onImport,
  onExport,
  ...table
}: Omit<DataTableProps<TeachingClass>, "config"> & {
  canCreate: boolean;
  canImport: boolean;
  canExport: boolean;
  onOpen: (target: TeachingClassTarget) => void;
  onManageStudents: (row: TeachingClass) => void;
  onRestore?: (id: string, version: number) => void;
  onImport: () => void;
  onExport: () => void;
}) {
  return (
    <div className="teaching-class-list">
      <DataTable
        {...table}
        config={{
          title: "教学班",
          description: "管理当前学年学期的选修教学班与学生名单",
          searchPlaceholder: "教学班名称",
          searchMaxLength: 100,
          recycleBin: true,
          permissions: [
            ...(canCreate ? ["school:teaching-class:create" as const] : []),
            ...(canImport ? ["school:teaching-class:import" as const] : []),
            ...(canExport ? ["school:teaching-class:export" as const] : []),
          ],
          filters: [
            {
              id: "status",
              label: "状态",
              options: [
                { id: "1", label: "启用" },
                { id: "0", label: "停用" },
              ],
            },
          ],
          actions: [
            ...(canImport
              ? [
                  {
                    id: "import" as const,
                    label: "导入",
                    permission: "school:teaching-class:import" as const,
                    onPress: onImport,
                  },
                ]
              : []),
            ...(canExport
              ? [
                  {
                    id: "export" as const,
                    label: "导出",
                    permission: "school:teaching-class:export" as const,
                    onPress: onExport,
                  },
                ]
              : []),
            {
              id: "create",
              label: "新增教学班",
              permission: "school:teaching-class:create",
              onPress: () => onOpen({ mode: "create" }),
            },
          ],
          columns: [
            {
              id: "name",
              label: "教学班名称",
              required: true,
              render: (row) => row.name,
            },
            {
              id: "sportItemCode",
              label: "运动项目",
              render: (row) => row.sportItemCode ?? "未设置",
            },
            {
              id: "teachers",
              label: "任课教师",
              render: (row) =>
                row.teachers.length > 0
                  ? row.teachers.map((teacher) => teacher.name).join("、")
                  : "未分配",
            },
            {
              id: "studentCount",
              label: "学生人数",
              render: (row) => `${row.studentCount} 人`,
            },
            {
              id: "status",
              label: "状态",
              render: (row) => teachingClassStatusLabel(row.status),
            },
            ...(table.query.deleted
              ? [
                  {
                    id: "deletedAt",
                    label: "删除时间",
                    render: (row: TeachingClass) =>
                      row.deletedAt
                        ? new Date(row.deletedAt).toLocaleString("zh-CN", {
                            hour12: false,
                          })
                        : "—",
                  },
                ]
              : []),
          ],
          rowLabel: (row) => row.name,
          rowActions: [
            {
              action: "restore",
              label: "恢复",
              confirmation:
                "恢复后将重新出现在列表中。如存在同名教学班将提示冲突。",
              onPress: (row) => onRestore?.(row.id, row.version),
            },
            {
              action: "update",
              label: "学生名单",
              opensDialog: true,
              onPress: onManageStudents,
            },
            {
              action: "update",
              label: "编辑",
              onPress: (row) => onOpen({ mode: "update", row }),
            },
            {
              action: "delete",
              label: "删除",
              danger: true,
              opensDialog: true,
              onPress: (row) => onOpen({ mode: "delete", row }),
            },
          ],
        }}
      />
    </div>
  );
}
