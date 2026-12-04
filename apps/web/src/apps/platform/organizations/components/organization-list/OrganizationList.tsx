import type { Organization, PermissionCode } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { TableQuery } from "../../../../../shared/components/data-table/types";
import {
  organizationRegionLabel,
  organizationStatusNames,
  organizationTypeFilters,
  organizationTypeNames,
} from "../../organization-state";
import "./OrganizationList.css";

export function OrganizationList({
  identityId,
  data,
  total,
  query,
  permissions,
  onQueryChange,
  onCreate,
  onEdit,
  onToggle,
  status,
}: {
  identityId: string;
  data: readonly Organization[] | undefined;
  total: number;
  query: TableQuery;
  permissions: readonly PermissionCode[];
  onQueryChange: (query: TableQuery) => void;
  onCreate: () => void;
  onEdit: (row: Organization) => void;
  onToggle: (row: Organization) => void;
  status: { loading: boolean; error: boolean; onRetry: () => void };
}) {
  return (
    <div className="organization-list">
      <DataTable
        scopeKey={identityId}
        config={{
          title: "机构管理",
          description:
            "维护教育局与代理商；学校组织由学校开通向导创建，不在本页新增。",
          searchable: true,
          searchPlaceholder: "搜索机构名称或区划",
          rowLabel: (row) => row.name,
          permissions: [...permissions],
          filters: [
            {
              id: "type",
              label: "机构类型",
              options: organizationTypeFilters,
            },
          ],
          actions: [
            {
              id: "create",
              label: "新增机构",
              permission: "platform:org:create",
              onPress: onCreate,
            },
          ],
          rowActions: [
            {
              action: "update",
              label: "编辑",
              opensDialog: true,
              onPress: onEdit,
            },
            {
              action: "toggle",
              label: "启用 / 停用",
              opensDialog: true,
              onPress: onToggle,
            },
          ],
          columns: [
            {
              id: "name",
              label: "机构名称",
              required: true,
              render: (row) => <strong>{row.name}</strong>,
            },
            {
              id: "type",
              label: "类型",
              render: (row) => organizationTypeNames[row.type],
            },
            {
              id: "parent",
              label: "上级机构",
              render: () => organizationTypeNames.company,
            },
            {
              id: "region",
              label: "负责范围",
              render: (row) => organizationRegionLabel(row),
            },
            {
              id: "status",
              label: "状态",
              render: (row) => (
                <span
                  className="organization-list-status"
                  data-status={row.status}
                >
                  {organizationStatusNames[row.status]}
                </span>
              ),
            },
          ],
        }}
        data={{
          items: [...(data ?? [])],
          total,
          page: query.page,
          pageSize: query.pageSize,
        }}
        query={query}
        onQueryChange={onQueryChange}
        status={status}
      />
      <p className="organization-list-note">
        教育局必须选择管辖区划；代理商区划可留空表示不限定注册地。停用后不影响历史数据。
      </p>
    </div>
  );
}
