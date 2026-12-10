import type { Student } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import type { StudentFilterOption } from "../../hooks/student-requests";
import {
  type StudentTarget,
  studentGenderLabel,
  studentStatusLabel,
} from "../../student-state";
import "./StudentList.css";

export function StudentList({
  canCreate,
  canImport,
  canExport,
  canResetPassword,
  classOptions,
  teachingClassOptions,
  onOpen,
  onRestore,
  onImport,
  onExport,
  onGenerateAccounts,
  onResetPassword,
  onInspect,
  ...table
}: Omit<DataTableProps<Student>, "config"> & {
  canCreate: boolean;
  canImport: boolean;
  canExport: boolean;
  canResetPassword: boolean;
  classOptions: readonly StudentFilterOption[];
  teachingClassOptions: readonly StudentFilterOption[];
  onOpen: (target: StudentTarget) => void;
  onRestore?: (id: string, version: number) => void;
  onImport: () => void;
  onExport: () => void;
  onGenerateAccounts: () => void;
  onResetPassword: (row: Student) => void;
  onInspect: (row: Student) => void;
}) {
  return (
    <div className="student-list">
      <DataTable
        {...table}
        config={{
          title: "学生管理",
          description: "管理当前学年本校学生档案，证件号默认脱敏展示",
          searchPlaceholder: "姓名或学号",
          searchMaxLength: 100,
          recycleBin: true,
          permissions: [
            ...(canCreate ? ["school:student:create" as const] : []),
            ...(canImport ? ["school:student:import" as const] : []),
            ...(canExport ? ["school:student:export" as const] : []),
            ...(canResetPassword
              ? ["school:student:reset-password" as const]
              : []),
          ],
          filters: [
            {
              id: "status",
              label: "学籍状态",
              options: [
                { id: "studying", label: "在读" },
                { id: "suspended", label: "休学" },
                { id: "graduated", label: "毕业" },
                { id: "transferred_out", label: "转出" },
              ],
            },
            ...(classOptions.length > 0
              ? [
                  {
                    id: "classId",
                    label: "行政班",
                    options: [...classOptions],
                  },
                ]
              : []),
            ...(teachingClassOptions.length > 0
              ? [
                  {
                    id: "teachingClassId",
                    label: "教学班",
                    options: [...teachingClassOptions],
                  },
                ]
              : []),
          ],
          actions: [
            ...(canImport
              ? [
                  {
                    id: "import" as const,
                    label: "导入",
                    permission: "school:student:import" as const,
                    onPress: onImport,
                  },
                ]
              : []),
            ...(canExport
              ? [
                  {
                    id: "export" as const,
                    label: "导出",
                    permission: "school:student:export" as const,
                    onPress: onExport,
                  },
                ]
              : []),
            ...(canResetPassword
              ? [
                  {
                    id: "secondary" as const,
                    label: "生成登录账号",
                    permission: "school:student:reset-password" as const,
                    onPress: onGenerateAccounts,
                  },
                ]
              : []),
            {
              id: "create",
              label: "新增学生",
              permission: "school:student:create",
              onPress: () => onOpen({ mode: "create" }),
            },
          ],
          columns: [
            {
              id: "studentNo",
              label: "学号",
              required: true,
              render: (row) => row.studentNo,
            },
            {
              id: "name",
              label: "姓名",
              required: true,
              render: (row) => row.name,
            },
            {
              id: "gender",
              label: "性别",
              render: (row) => studentGenderLabel(row.gender),
            },
            {
              id: "className",
              label: "行政班",
              render: (row) => row.className,
            },
            {
              id: "teachingClasses",
              label: "所在教学班",
              render: (row) =>
                row.teachingClasses.length > 0
                  ? row.teachingClasses.join("、")
                  : "未分班",
            },
            {
              id: "maskedIdNo",
              label: "证件号",
              render: (row) => row.maskedIdNo,
            },
            {
              id: "status",
              label: "状态",
              render: (row) => studentStatusLabel(row.status),
            },
            ...(table.query.deleted
              ? [
                  {
                    id: "deletedAt",
                    label: "删除时间",
                    render: (row: Student) =>
                      row.deletedAt
                        ? new Date(row.deletedAt).toLocaleString("zh-CN", {
                            hour12: false,
                          })
                        : "—",
                  },
                ]
              : []),
          ],
          rowLabel: (row) => `${row.name}（${row.studentNo}）`,
          ...(table.query.deleted
            ? {}
            : { rowDetails: { label: "详情", onPress: onInspect } }),
          rowActions: [
            {
              action: "restore",
              label: "恢复",
              confirmation:
                "恢复后将重新出现在列表中。如存在同学号或同证件的在读学生将提示冲突。",
              onPress: (row) => onRestore?.(row.id, row.version),
            },
            ...(canResetPassword
              ? [
                  {
                    action: "reset-password",
                    label: "重置密码",
                    confirmation:
                      "重置后旧密码立即失效，学生首次登录必须修改新密码。确定重置吗？",
                    onPress: (row: Student) => onResetPassword(row),
                  },
                ]
              : []),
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
