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
  ...table
}: Omit<DataTableProps<Major>, "config"> & {
  collegeName: string;
  canCreate: boolean;
  canImport: boolean;
  canExport: boolean;
  onOpen: (target: CollegeTarget) => void;
  onImport: () => void;
  onExport: () => void;
}) {
  return (
    <div className="major-list">
      <DataTable
        {...table}
        config={{
          title: "专业",
          description: collegeName,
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
          rowLabel: (row) => row.name,
          rowActions: [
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
