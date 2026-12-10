import type {
  AdministrativeClass,
  ClassGradeOption,
  ClassWorkspaceOptions,
} from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import { ClassFilters } from "../class-filters/ClassFilters";
import { ClassTeachers } from "../class-teachers/ClassTeachers";
import "./ClassList.css";
export type ClassTarget = { id: string; mode: "view" | "update" | "delete" };
export function ClassList({
  scopeKey,
  headingAccessory,
  onOpen,
  onRestore,
  grades = [],
  structure,
  isUniversity = false,
  canCreate = false,
  canImport = false,
  canExport = false,
  onCreate = () => {},
  onImport = () => {},
  onExport = () => {},
  ...table
}: Omit<DataTableProps<AdministrativeClass>, "config"> & {
  onOpen: (target: ClassTarget) => void;
  onRestore?: (id: string, version: number) => void;
  grades?: readonly ClassGradeOption[];
  structure?: ClassWorkspaceOptions | undefined;
  isUniversity?: boolean;
  canCreate?: boolean;
  canImport?: boolean;
  canExport?: boolean;
  onCreate?: () => void;
  onImport?: () => void;
  onExport?: () => void;
}) {
  return (
    <div className="class-list">
      <DataTable
        {...table}
        scopeKey={`${scopeKey}:${isUniversity ? "university" : "school"}`}
        {...(isUniversity && structure
          ? {
              filterBar: (
                <ClassFilters
                  key={JSON.stringify(table.query)}
                  query={table.query}
                  candidates={structure}
                  disabled={!!table.status?.loading}
                  onChange={table.onQueryChange}
                />
              ),
            }
          : {})}
        {...(headingAccessory ? { headingAccessory } : {})}
        config={{
          title: "班级管理",
          searchPlaceholder: "班级名称",
          searchMaxLength: 100,
          recycleBin: true,
          permissions: [
            ...(canCreate ? ["school:class:create" as const] : []),
            ...(canImport ? ["school:class:import" as const] : []),
            ...(canExport ? ["school:class:export" as const] : []),
          ],
          actions: [
            ...(canImport
              ? [
                  {
                    id: "import" as const,
                    label: "导入",
                    permission: "school:class:import" as const,
                    onPress: onImport,
                  },
                ]
              : []),
            ...(canExport
              ? [
                  {
                    id: "export" as const,
                    label: "导出",
                    permission: "school:class:export" as const,
                    onPress: onExport,
                  },
                ]
              : []),
            {
              id: "create",
              label: "新增班级",
              permission: "school:class:create",
              onPress: onCreate,
            },
          ],
          filters: [
            {
              id: "grade",
              label: "全部年级",
              options: grades.map((grade) => ({
                id: String(grade.code),
                label: grade.name,
              })),
            },
          ],
          rowLabel: (row) => row.displayName,
          ...(table.query.deleted
            ? {}
            : {
                rowDetails: {
                  label: "详情",
                  onPress: (row: AdministrativeClass) =>
                    onOpen({ id: row.id, mode: "view" }),
                },
              }),
          rowActions: [
            {
              action: "restore",
              label: "恢复",
              confirmation:
                "恢复后将重新出现在列表中。如存在同年级同班号的在用班级将提示冲突。",
              onPress: (row) => onRestore?.(row.id, row.version),
            },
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
            ...(isUniversity || table.data.items.some((row) => row.stage === 4)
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
            ...(table.query.deleted
              ? [
                  {
                    id: "deletedAt",
                    label: "删除时间",
                    render: (row: AdministrativeClass) =>
                      row.deletedAt
                        ? new Date(row.deletedAt).toLocaleString("zh-CN", {
                            hour12: false,
                          })
                        : "—",
                  },
                ]
              : []),
          ],
        }}
      />
    </div>
  );
}
