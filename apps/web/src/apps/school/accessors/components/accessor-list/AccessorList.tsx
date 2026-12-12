import { Chip } from "@heroui/react";
import type { SchoolAccessor } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import { accessorKindLabels } from "../../accessor-labels";
import "./AccessorList.css";

type AccessorRow = SchoolAccessor & { id: string; allowedActions: string[] };

function toRows(items: readonly SchoolAccessor[]): AccessorRow[] {
  return items.map((item) => ({
    ...item,
    id: item.identityId,
    allowedActions: [],
  }));
}

export function AccessorList({
  data,
  ...table
}: Omit<DataTableProps<AccessorRow>, "config" | "data"> & {
  data: DataTableProps<AccessorRow>["data"];
}) {
  return (
    <div className="accessor-list">
      <DataTable
        {...table}
        data={{ ...data, items: toRows(data.items as SchoolAccessor[]) }}
        config={{
          title: "当前可访问人员",
          hideTitle: true,
          description:
            "公司人员按自身数据范围直接访问，代理商人员以学校授权为准；这里只显示姓名与能做的事。",
          searchable: false,
          permissions: ["school:accessor:view"],
          columns: [
            {
              id: "name",
              label: "姓名",
              required: true,
              render: (row) => row.name,
            },
            {
              id: "kind",
              label: "类型",
              render: (row) => (
                <Chip size="sm" variant="soft">
                  {accessorKindLabels[row.kind]}
                </Chip>
              ),
            },
            {
              id: "organization",
              label: "所属组织",
              render: (row) => row.organizationName,
            },
            {
              id: "department",
              label: "部门",
              render: (row) => row.departmentName ?? "未分配",
            },
            {
              id: "capabilities",
              label: "能做的事",
              render: (row) =>
                row.capabilities.length
                  ? row.capabilities.join("、")
                  : "暂无学校业务查看范围",
            },
          ],
          rowLabel: (row) => row.name,
        }}
      />
    </div>
  );
}
