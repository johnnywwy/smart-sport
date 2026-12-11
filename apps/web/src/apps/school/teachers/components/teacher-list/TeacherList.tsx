import type { Teacher } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import { MaskedField } from "../../../../../shared/components/masked-field/MaskedField";
import "./TeacherList.css";
export function TeacherList(
  props: Omit<DataTableProps<Teacher>, "config"> & {
    canCreate?: boolean;
    canImport?: boolean;
    canExport?: boolean;
    onCreate?: () => void;
    onAppend?: () => void;
    onImport?: () => void;
    onExport?: () => void;
    onAssign?: (row: Teacher) => void;
    onEdit?: (row: Teacher) => void;
    onDelete?: (row: Teacher) => void;
    onRestore?: (row: Teacher) => void;
  },
) {
  const {
    canCreate = false,
    canImport = false,
    canExport = false,
    onCreate = () => {},
    onAppend = () => {},
    onImport = () => {},
    onExport = () => {},
    onAssign = () => {},
    onEdit = () => {},
    onDelete = () => {},
    onRestore = () => {},
    ...table
  } = props;
  return (
    <DataTable
      {...table}
      config={{
        title: "教师管理",
        description: "教师资料与任课安排；手机号默认脱敏。",
        searchPlaceholder: "教师姓名",
        searchMaxLength: 100,
        recycleBin: true,
        permissions: [
          ...(canCreate ? ["school:teacher:create" as const] : []),
          ...(canImport ? ["school:teacher:import" as const] : []),
          ...(canExport ? ["school:teacher:export" as const] : []),
        ],
        actions: [
          ...(canImport
            ? [
                {
                  id: "import" as const,
                  label: "导入",
                  permission: "school:teacher:import" as const,
                  onPress: onImport,
                },
              ]
            : []),
          ...(canExport
            ? [
                {
                  id: "export" as const,
                  label: "导出",
                  permission: "school:teacher:export" as const,
                  onPress: onExport,
                },
              ]
            : []),
          {
            id: "secondary",
            label: "新增教师",
            permission: "school:teacher:create",
            onPress: onCreate,
          },
          {
            id: "create",
            label: "追加已有账号",
            permission: "school:teacher:create",
            onPress: onAppend,
          },
        ],
        columns: [
          {
            id: "name",
            label: "姓名",
            required: true,
            render: (row) => <strong>{row.name}</strong>,
          },
          {
            id: "gender",
            label: "性别",
            render: (row) => (row.gender === 1 ? "男" : "女"),
          },
          {
            id: "phone",
            label: "手机号",
            render: (row) => <MaskedField masked={row.phone} />,
          },
          ...(table.query.deleted
            ? [
                {
                  id: "deletedAt",
                  label: "删除时间",
                  render: (row: Teacher) =>
                    row.deletedAt
                      ? new Date(row.deletedAt).toLocaleString("zh-CN", {
                          hour12: false,
                        })
                      : "—",
                },
              ]
            : []),
        ],
        rowActions: [
          {
            action: "restore",
            label: "恢复",
            confirmation:
              "恢复后教师档案与校内身份将重新启用，原登录会话不会恢复，教师需重新登录。",
            onPress: onRestore,
          },
          {
            action: "update",
            label: "设置任课",
            opensDialog: true,
            onPress: onAssign,
          },
          {
            action: "update",
            label: "编辑",
            onPress: onEdit,
          },
          {
            action: "delete",
            label: "停用",
            danger: true,
            opensDialog: true,
            onPress: onDelete,
          },
        ],
        rowLabel: (row) => row.name,
      }}
    />
  );
}
