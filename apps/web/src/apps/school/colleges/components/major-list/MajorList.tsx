import type { Major } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import type { CollegeTarget } from "../../college-state";
import "./MajorList.css";
export function MajorList({
  collegeName,
  canCreate,
  canImport,
  canExport,
  onOpen,
  onImport,
  onExport,
  onRestore,
  ...table
}: Omit<DataTableProps<Major>, "config"> & {
  collegeName: string;
  canCreate: boolean;
  canImport: boolean;
  canExport: boolean;
  onOpen: (target: CollegeTarget) => void;
  onImport: () => void;
  onExport: () => void;
  onRestore: (
    kind: "college" | "major",
    id: string,
    version: number,
    label: string,
  ) => void;
}) {
  return (
    <div className="major-list">
      <DataTable
        {...table}
        config={{
          title: collegeName ? `${collegeName} · 专业` : "专业",
          searchPlaceholder: "专业名称",
          searchMaxLength: 100,
          permissions: [
            ...(canCreate ? ["school:college:create" as const] : []),
            ...(canImport ? ["school:college:import" as const] : []),
            ...(canExport ? ["school:college:export" as const] : []),
          ],
          actions: [
            ...(canImport
              ? [
                  {
                    id: "import" as const,
                    label: "导入",
                    permission: "school:college:import" as const,
                    onPress: onImport,
                  },
                ]
              : []),
            ...(canExport
              ? [
                  {
                    id: "export" as const,
                    label: "导出",
                    permission: "school:college:export" as const,
                    onPress: onExport,
                  },
                ]
              : []),
            {
              id: "create",
              label: "新增专业",
              permission: "school:college:create",
              onPress: () => onOpen({ kind: "major", mode: "create" }),
            },
          ],
          recycleBin: true,
          columns: [
            {
              id: "name",
              label: "专业名称",
              required: true,
              render: (row) => <strong>{row.name}</strong>,
            },
            {
              id: "college",
              label: "所属学院",
              render: (row) => row.collegeName,
            },
          ],
          ...(table.query.deleted
            ? [
                {
                  id: "deletedAt",
                  label: "删除时间",
                  render: (row: Major) =>
                    row.deletedAt
                      ? new Date(row.deletedAt).toLocaleString("zh-CN", {
                          hour12: false,
                        })
                      : "—",
                },
              ]
            : []),
          rowLabel: (row) => row.name,
          rowActions: [
            {
              action: "restore",
              label: "恢复",
              confirmation:
                "恢复后将重新出现在列表中。如存在同名专业将提示冲突。",
              onPress: (row) =>
                onRestore("major", row.id, row.version, row.name),
            },
            {
              action: "update",
              label: "编辑",
              onPress: (row) =>
                onOpen({ kind: "major", mode: "update", id: row.id }),
            },
            {
              action: "delete",
              label: "删除",
              danger: true,
              opensDialog: true,
              onPress: (row) =>
                onOpen({ kind: "major", mode: "delete", id: row.id }),
            },
          ],
        }}
      />
    </div>
  );
}
