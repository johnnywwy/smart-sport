import { Chip } from "@heroui/react";
import type { SchoolAccessRecord } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import { accessIdentityLabels, formatAccessTime } from "../../accessor-labels";
import "./AccessRecordList.css";

const actionLabels: Record<string, string> = {
  "student.sensitive.view": "查看学生敏感信息",
  "teacher.sensitive.view": "查看教师敏感信息",
};

type AccessRecordRow = SchoolAccessRecord & { allowedActions: string[] };

export function AccessRecordList({
  data,
  ...table
}: Omit<DataTableProps<AccessRecordRow>, "config" | "data"> & {
  data: DataTableProps<AccessRecordRow>["data"];
}) {
  return (
    <div className="access-record-list">
      <DataTable
        {...table}
        data={{
          ...data,
          items: data.items.map((item) => ({
            ...item,
            allowedActions: [],
          })),
        }}
        config={{
          title: "最近 30 天访问记录",
          hideTitle: true,
          description:
            "只显示外部人员访问本校的操作摘要；本校人员的操作请在操作记录中查看。",
          searchable: false,
          permissions: ["school:accessor:view"],
          columns: [
            {
              id: "operator",
              label: "访问人",
              required: true,
              render: (row) => row.operatorName ?? "原账号",
            },
            {
              id: "identity",
              label: "身份类型",
              render: (row) =>
                row.identityType
                  ? (accessIdentityLabels[row.identityType] ?? "外部人员")
                  : "外部人员",
            },
            {
              id: "organization",
              label: "所属组织",
              render: (row) => row.organizationName ?? "原组织",
            },
            {
              id: "action",
              label: "操作",
              render: (row) => (
                <span className="access-record-action">
                  {actionLabels[row.action] ?? row.action}
                  {row.sensitiveViewed && (
                    <Chip size="sm" variant="soft" color="danger">
                      敏感查看
                    </Chip>
                  )}
                </span>
              ),
            },
            {
              id: "createdAt",
              label: "时间",
              render: (row) => formatAccessTime(row.createdAt),
            },
          ],
          rowLabel: (row) => row.operatorName ?? "外部访问记录",
        }}
      />
    </div>
  );
}
