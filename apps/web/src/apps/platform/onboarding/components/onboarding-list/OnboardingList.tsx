import type {
  OnboardingDraft,
  OnboardingOptions,
  onboardingListSchema,
} from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { TableQuery } from "../../../../../shared/components/data-table/types";
import {
  onboardingPermissions,
  onboardingStatusNames,
  onboardingSteps,
} from "../../onboarding-state";
import "./OnboardingList.css";
export function OnboardingList({
  identityId,
  data,
  options,
  query,
  onQueryChange,
  onCreate,
  onOpen,
  status,
}: {
  identityId: string;
  data: ReturnType<typeof onboardingListSchema.parse> | undefined;
  options: OnboardingOptions;
  query: TableQuery;
  onQueryChange: (query: TableQuery) => void;
  onCreate: () => void;
  onOpen: (row: OnboardingDraft) => void;
  status: { loading: boolean; error: boolean; onRetry: () => void };
}) {
  return (
    <div className="onboarding-list">
      <DataTable
        scopeKey={identityId}
        config={{
          title: "学校开通",
          description: "新建学校，并继续本人尚未办完的开通流程。",
          searchable: false,
          permissions: onboardingPermissions(options),
          rowLabel: (row) => row.school?.name ?? "未命名学校",
          filters: [
            {
              id: "status",
              label: "开通进度",
              options: Object.entries(onboardingStatusNames).map(
                ([id, label]) => ({ id, label }),
              ),
            },
          ],
          actions: [
            {
              id: "create",
              label: "开通学校",
              permission: "platform:onboarding:create",
              onPress: onCreate,
            },
          ],
          rowDetails: {
            label: "查看进度 / 继续开通",
            onPress: onOpen,
          },
          columns: [
            {
              id: "name",
              label: "学校",
              render: (row) => (
                <strong>{row.school?.name ?? "未命名学校"}</strong>
              ),
            },
            {
              id: "status",
              label: "开通进度",
              render: (row) => (
                <span
                  className="onboarding-list-status"
                  data-failed={row.status === "provision_failed"}
                >
                  {onboardingStatusNames[row.status]}
                </span>
              ),
            },
            {
              id: "step",
              label: "当前步骤",
              render: (row) =>
                `第${row.step}步 · ${onboardingSteps[row.step - 1]}`,
            },
            {
              id: "service",
              label: "申请类型",
              render: (row) =>
                row.service
                  ? row.service.mode === "trial"
                    ? "试用"
                    : "合同"
                  : "未填写",
            },
            {
              id: "updated",
              label: "最近保存",
              render: (row) =>
                new Intl.DateTimeFormat("zh-CN", {
                  timeZone: "Asia/Shanghai",
                  dateStyle: "short",
                  timeStyle: "short",
                }).format(new Date(row.updatedAt)),
            },
          ],
        }}
        data={
          data ?? {
            items: [],
            total: 0,
            page: query.page,
            pageSize: query.pageSize,
          }
        }
        query={query}
        onQueryChange={onQueryChange}
        status={status}
      />
      <p className="onboarding-list-note">
        这里只展示当前组织身份创建的开通记录；不会显示其他同事的草稿。
      </p>
    </div>
  );
}
