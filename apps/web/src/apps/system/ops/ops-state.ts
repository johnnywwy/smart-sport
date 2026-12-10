import type { OpsOverview, TenantStatus } from "@smart-sport/contracts";

export const tenantStatusNames: Record<TenantStatus, string> = {
  provisioning: "开通中",
  active: "使用中",
  failed: "开通失败",
  suspended: "已停用",
  archived: "已归档",
  destroyed: "已销毁",
};

export function opsAttentionTotal(overview: OpsOverview | undefined) {
  if (!overview) return 0;
  return (
    overview.queueFailedCount +
    overview.tenantAttentionCount +
    overview.failedTaskCount
  );
}
