import { Button } from "@heroui/react";
import type { College } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import type { CollegeTarget } from "../../college-state";
import "./CollegeList.css";
export function CollegeList({
  selectedId,
  canCreate,
  onSelect,
  onOpen,
  ...table
}: Omit<DataTableProps<College>, "config"> & {
  selectedId: string | null;
  canCreate: boolean;
  onSelect: (college: College) => void;
  onOpen: (target: CollegeTarget) => void;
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
          permissions: canCreate ? ["school:college:create"] : [],
          activeRowId: selectedId ?? undefined,
          actions: [
            {
              id: "create",
              label: "新增学院",
              permission: "school:college:create",
              onPress: () => onOpen({ kind: "college", mode: "create" }),
            },
          ],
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
          rowLabel: (row) => row.name,
          rowActions: [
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
