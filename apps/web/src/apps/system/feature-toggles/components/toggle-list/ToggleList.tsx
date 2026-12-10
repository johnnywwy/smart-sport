import { Chip } from "@heroui/react";
import type { FeatureToggle } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import { scopeLabel, targetLabel } from "../../toggle-state";
import "./ToggleList.css";

import type { TableQuery } from "../../../../../shared/components/data-table/types";
export type ToggleListQuery = TableQuery;

export function ToggleList({
  identityId,
  items,
  query,
  onQueryChange,
  onToggle,
  onDelete,
}: {
  identityId: string;
  items: FeatureToggle[];
  query: ToggleListQuery;
  onQueryChange: (q: TableQuery) => void;
  onToggle: (row: FeatureToggle) => void;
  onDelete: (row: FeatureToggle) => void;
}) {
  const keyword = query.keyword?.trim().toLowerCase();
  const filtered = keyword
    ? items.filter((r) =>
        `${r.appCode}:${r.featureCode} ${r.scope} ${r.targetId ?? ""}`
          .toLowerCase()
          .includes(keyword),
      )
    : items;
  const start = (query.page - 1) * query.pageSize;
  const pageItems = filtered.slice(start, start + query.pageSize);
  return (
    <DataTable
      scopeKey={identityId}
      config={{
        title: "功能开关",
        description:
          "全局、学校、组织三级关停口径：最具体层级优先，无行默认开启；关闭后导航隐藏且接口返回“该功能已关闭”。",
        searchPlaceholder: "功能码 / 作用域 / 目标",
        permissions: [],
        rowLabel: (row) => `${row.appCode}:${row.featureCode}`,
        rowActions: [
          {
            action: "update",
            label: "切换状态",
            onPress: onToggle,
          },
          { action: "delete", label: "删除恢复默认", onPress: onDelete },
        ],
        columns: [
          {
            id: "feature",
            label: "功能",
            required: true,
            sortable: true,
            render: (row) => (
              <strong>
                {row.appCode}:{row.featureCode}
              </strong>
            ),
          },
          {
            id: "scope",
            label: "作用域",
            render: (row) => scopeLabel[row.scope],
          },
          {
            id: "target",
            label: "目标",
            render: (row) => (
              <span className="feature-toggle-target">{targetLabel(row)}</span>
            ),
          },
          {
            id: "enabled",
            label: "状态",
            render: (row) =>
              row.enabled ? (
                <Chip color="success" variant="soft">
                  已开启
                </Chip>
              ) : (
                <Chip color="danger" variant="soft">
                  已关闭
                </Chip>
              ),
          },
          {
            id: "updatedAt",
            label: "最近修改",
            sortable: true,
            render: (row) => (
              <time dateTime={row.updatedAt}>
                {new Date(row.updatedAt).toLocaleString("zh-CN")}
              </time>
            ),
          },
        ],
      }}
      data={{
        items: pageItems,
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      }}
      query={query}
      onQueryChange={onQueryChange}
    />
  );
}
