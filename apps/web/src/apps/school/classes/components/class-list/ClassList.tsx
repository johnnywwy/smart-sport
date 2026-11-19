import type { AdministrativeClass } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import { ClassTeachers } from "../class-teachers/ClassTeachers";
import "./ClassList.css";
export type ClassTarget = { id: string; mode: "view" | "update" | "delete" };
export function ClassList({
  scopeKey,
  headingAccessory,
  onOpen,
  ...table
}: Omit<DataTableProps<AdministrativeClass>, "config"> & {
  onOpen: (target: ClassTarget) => void;
}) {
  return (
    <div className="class-list">
      <DataTable
        {...table}
        scopeKey={`${scopeKey}:${table.data.items.some((row) => row.stage === 4) ? "university" : "school"}`}
        {...(headingAccessory ? { headingAccessory } : {})}
        config={{
          title: "班级管理",
          searchPlaceholder: "班级名称",
          searchMaxLength: 100,
          permissions: [],
          rowLabel: (row) => row.displayName,
          rowDetails: {
            label: "详情",
            onPress: (row) => onOpen({ id: row.id, mode: "view" }),
          },
          rowActions: [
            {
              action: "update",
              label: "编辑",
              onPress: (row) => onOpen({ id: row.id, mode: "update" }),
            },
            {
              action: "delete",
              label: "删除",
              danger: true,
              opensDialog: true,
              onPress: (row) => onOpen({ id: row.id, mode: "delete" }),
            },
          ],
          columns: [
            {
              id: "name",
              label: "班级",
              required: true,
              render: (row) => <strong>{row.displayName}</strong>,
            },
            {
              id: "entryYear",
              label: "入学年份",
              render: (row) => row.entryYear,
            },
            {
              id: "head",
              label: "班主任",
              render: (row) => <ClassTeachers row={row} kind="head" />,
            },
            {
              id: "pe",
              label: "体育教师",
              render: (row) => <ClassTeachers row={row} kind="pe" />,
            },
            {
              id: "studentCount",
              label: "学生数",
              render: (row) => row.studentCount,
            },
            ...(table.data.items.some((row) => row.stage === 4)
              ? [
                  {
                    id: "major",
                    label: "院系 / 专业",
                    render: (row: AdministrativeClass) =>
                      [row.college?.name, row.major?.name]
                        .filter(Boolean)
                        .join(" / ") || "—",
                  },
                ]
              : []),
          ],
        }}
      />
    </div>
  );
}
