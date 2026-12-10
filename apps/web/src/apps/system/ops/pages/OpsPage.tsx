import { Button } from "@heroui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FailedTasks } from "../components/failed-tasks/FailedTasks";
import { OpsOverview } from "../components/ops-overview/OpsOverview";
import { QueueFailures } from "../components/queue-failures/QueueFailures";
import { TenantMigrations } from "../components/tenant-migrations/TenantMigrations";
import {
  opsFailedTasksOptions,
  opsOverviewOptions,
  opsQueueFailuresOptions,
  opsTenantMigrationsOptions,
  refreshOps,
} from "../hooks/ops-requests";
import { useOpsMutations } from "../hooks/use-ops-mutations";
import "./OpsPage.css";

export function OpsPage({ identityId }: { identityId: string }) {
  const client = useQueryClient();
  const mutations = useOpsMutations(identityId);
  const overview = useQuery(opsOverviewOptions(identityId));
  const queue = useQuery(opsQueueFailuresOptions(identityId));
  const tenants = useQuery(opsTenantMigrationsOptions(identityId));
  const failed = useQuery(opsFailedTasksOptions(identityId));

  const refresh = () => {
    void refreshOps(client, identityId);
  };

  return (
    <div className="ops-page">
      <header className="ops-page-header">
        <div>
          <h1>平台运维</h1>
          <p>查看队列死信、学校库迁移状态与失败任务，并按权限重试。</p>
        </div>
        <Button variant="secondary" onPress={refresh}>
          刷新
        </Button>
      </header>

      <OpsOverview
        data={overview.data}
        loading={overview.isPending}
        error={overview.isError}
      />
      <QueueFailures
        identityId={identityId}
        data={queue.data}
        loading={queue.isPending}
        error={queue.isError}
        canUpdate
        onRetryItem={(datasource, id, context) =>
          mutations.retryQueue(datasource, id, context)
        }
        onRefresh={() => void queue.refetch()}
      />
      <TenantMigrations
        identityId={identityId}
        data={tenants.data}
        loading={tenants.isPending}
        error={tenants.isError}
        canUpdate
        onRetryItem={(schoolId, version, context) =>
          mutations.retryTenant(schoolId, version, context)
        }
        onRefresh={() => void tenants.refetch()}
      />
      <FailedTasks
        data={failed.data}
        loading={failed.isPending}
        error={failed.isError}
        onRefresh={() => void failed.refetch()}
      />
    </div>
  );
}
