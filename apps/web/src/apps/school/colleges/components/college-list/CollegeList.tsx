import { Button } from "@heroui/react";
import type { College } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import type { CollegeTarget } from "../../college-state";
import "./CollegeList.css";
export function CollegeList({
  selectedId,
  canCreate,
  canImport,
  canExport,
  onSelect,
  onOpen,
  onImport,
  onExport,
  onRestore,
  ...table
}: Omit<DataTableProps<College>, "config"> & {
  selectedId: string | null;
  canCreate: boolean;
  canImport: boolean;
  canExport: boolean;
  onSelect: (college: College) => void;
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
    <div className="college-list">
      <DataTable
        {...table}
        config={{
          title: "学院",
          description: "选择学院，查看所属专业",
          searchPlaceholder: "学院名称",
          searchMaxLength: 100,
          permissions: [
            ...(canCreate ? ["school:college:create" as const] : []),
            ...(canImport ? ["school:college:import" as const] : []),
            ...(canExport ? ["school:college:export" as const] : []),
          ],
          activeRowId: selectedId ?? undefined,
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
              label: "新增学院",
              permission: "school:college:create",
              onPress: () => onOpen({ kind: "college", mode: "create" }),
            },
          ],
          recycleBin: true,
          columns: [
            {
              id: "name",
              label: "学院名称",
              required: true,
              render: (row) => (
                <Button
                  variant="tertiary"
                  className="college-select"
                  aria-label={`查看${row.name}的专业`}
                  aria-pressed={selectedId === row.id}
                  onPress={() => onSelect(row)}
                >
                  {row.name}
                </Button>
              ),
            },
          ],
          ...(table.query.deleted
            ? [
                {
                  id: "deletedAt",
                  label: "删除时间",
                  render: (row: College) =>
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
                "恢复后将重新出现在列表中。如存在同名学院将提示冲突。",
              onPress: (row) =>
                onRestore("college", row.id, row.version, row.name),
            },
            {
              action: "update",
              label: "编辑",
              onPress: (row) =>
                onOpen({ kind: "college", mode: "update", id: row.id }),
            },
            {
              action: "delete",
              label: "删除",
              danger: true,
              opensDialog: true,
              onPress: (row) =>
                onOpen({ kind: "college", mode: "delete", id: row.id }),
            },
          ],
        }}
      />
    </div>
  );
}
