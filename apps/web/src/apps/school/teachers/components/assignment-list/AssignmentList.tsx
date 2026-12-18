import type { TeacherAssignment } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
export function AssignmentList(
  props: Omit<DataTableProps<TeacherAssignment>, "config"> & {
    onCopyLastYear?: () => void;
  },
) {
  const { onCopyLastYear = () => {}, ...table } = props;
  return (
    <DataTable
      {...table}
      config={{
        title: "任课安排",
        hideTitle: true,
        description: "按当前学年学期展示有效任课关系。",
        searchable: false,
        permissions: [],
        actions: [
          {
            id: "secondary",
            label: "复制上学年",
            permission: "school:teacher:update",
            onPress: onCopyLastYear,
          },
        ],
        filters: [
          {
            id: "classKind",
            label: "全部班型",
            options: [
              { id: "admin", label: "行政班" },
              { id: "teaching", label: "教学班" },
            ],
          },
        ],
        columns: [
          {
            id: "teacherName",
            label: "教师",
            required: true,
            render: (row) => row.teacherName,
          },
          { id: "className", label: "班级", render: (row) => row.className },
          {
            id: "classKind",
            label: "班型",
            render: (row) => (row.classKind === "admin" ? "行政班" : "教学班"),
          },
          {
            id: "subject",
            label: "科目",
            render: (row) => (row.subject === "pe" ? "体育" : row.subject),
          },
          {
            id: "isHead",
            label: "班主任",
            render: (row) => (row.isHead ? "是" : "否"),
          },
        ],
        rowLabel: (row) => `${row.teacherName} · ${row.className}`,
      }}
    />
  );
}
