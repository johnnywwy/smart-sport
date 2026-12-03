import type { Subscription } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { TableQuery } from "../../../../../shared/components/data-table/types";
import {
  formatShanghaiDate,
  subscriptionStatusFilters,
  subscriptionStatusNames,
} from "../../subscription-state";
import "./SubscriptionList.css";

export function SubscriptionList({
  identityId,
  data,
  total,
  query,
  onQueryChange,
  onOpen,
  status,
}: {
  identityId: string;
  data: readonly Subscription[] | undefined;
  total: number;
  query: TableQuery;
  onQueryChange: (query: TableQuery) => void;
  onOpen: (row: Subscription) => void;
  status: { loading: boolean; error: boolean; onRetry: () => void };
}) {
  return (
    <div className="subscription-list">
      <DataTable
        scopeKey={identityId}
        config={{
          title: "服务与应用",
          description:
            "查看各校服务期与已开通应用；开通、续约和变更申请都在学校详情提交并由平台审核。",
          searchable: true,
          searchPlaceholder: "搜索学校名称",
          rowLabel: (row) => row.schoolName,
          permissions: ["platform:subscription:view"],
          filters: [
            {
              id: "status",
              label: "服务状态",
              options: subscriptionStatusFilters,
            },
            {
              id: "expiringInDays",
              label: "到期时间",
              options: [
                { id: "30", label: "30 天内到期" },
                { id: "90", label: "90 天内到期" },
              ],
            },
          ],
          rowDetails: {
            label: "查看服务与应用",
            onPress: onOpen,
          },
          columns: [
            {
              id: "school",
              label: "学校",
              render: (row) => <strong>{row.schoolName}</strong>,
            },
            { id: "no", label: "服务编号", render: (row) => row.no },
            {
              id: "contract",
              label: "合同编号",
              render: (row) => row.contractNo ?? "试用",
            },
            {
              id: "period",
              label: "服务期",
              render: (row) =>
                `${formatShanghaiDate(row.serviceStart)} 至 ${formatShanghaiDate(row.serviceEnd)}`,
            },
            {
              id: "grace",
              label: "宽限期",
              render: (row) => `${row.graceDays} 天`,
            },
            {
              id: "status",
              label: "状态",
              render: (row) => (
                <span
                  className="subscription-list-status"
                  data-status={row.status}
                >
                  {subscriptionStatusNames[row.status]}
                </span>
              ),
            },
            {
              id: "sales",
              label: "负责销售",
              render: (row) => row.salesName ?? "未指定",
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
      <p className="subscription-list-note">
        列表只包含服务范围可见的学校；范围外学校不会出现在这里。
      </p>
    </div>
  );
}
