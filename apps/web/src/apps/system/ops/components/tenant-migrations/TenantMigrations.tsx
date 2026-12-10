import { Button, Spinner } from "@heroui/react";
import type {
  OpsTenantMigration,
  OpsTenantMigrations,
  TenantStatus,
} from "@smart-sport/contracts";
import { opsRetryBodySchema } from "@smart-sport/contracts";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { tenantStatusNames } from "../../ops-state";
import "../ops-section.css";

function statusLabel(status: TenantStatus) {
  return tenantStatusNames[status];
}

export function TenantMigrations({
  identityId,
  data,
  loading,
  error,
  canUpdate,
  onRetryItem,
  onRefresh,
}: {
  identityId: string;
  data: OpsTenantMigrations | undefined;
  loading: boolean;
  error: boolean;
  canUpdate: boolean;
  onRetryItem: (
    schoolId: string,
    version: number,
    context: FormSubmissionContext,
  ) => Promise<unknown>;
  onRefresh: () => void;
}) {
  const [confirming, setConfirming] = useState<OpsTenantMigration | null>(null);

  if (loading)
    return (
      <section className="ops-section" role="status">
        <h2>学校库迁移状态</h2>
        <div className="ops-section-state">
          <Spinner size="sm" />
          <p>正在加载学校库迁移状态…</p>
        </div>
      </section>
    );
  if (error || !data)
    return (
      <section className="ops-section" role="alert">
        <h2>学校库迁移状态</h2>
        <div className="ops-section-state">
          <p>学校库迁移状态加载失败。</p>
          <Button size="sm" variant="secondary" onPress={onRefresh}>
            重新加载
          </Button>
        </div>
      </section>
    );

  return (
    <section className="ops-section">
      <header className="ops-section-header">
        <h2>学校库迁移状态</h2>
        <span className="ops-section-meta">仅显示开通中或失败的学校库</span>
      </header>
      {data.items.length === 0 ? (
        <p className="ops-section-empty">所有学校库迁移均已正常完成。</p>
      ) : (
        <ul className="ops-section-list">
          {data.items.map((item) => (
            <li key={item.schoolId}>
              <div>
                <strong>{item.schoolName}</strong>
                <p>
                  {statusLabel(item.status)} · schema 版本 {item.schemaVersion}{" "}
                  · 数据源 {item.datasource}
                  {item.lastError ? ` · ${item.lastError}` : ""}
                </p>
              </div>
              {canUpdate && item.canRetry && (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => setConfirming(item)}
                >
                  重试迁移
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {confirming && (
        <FormDialog
          isOpen
          scopeKey={`${identityId}:${confirming.schoolId}:${confirming.version}`}
          dialogClassName="ops-tenant-retry-dialog"
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title="重试学校库迁移"
          description="将按目标库迁移历史安全重跑，不重复执行已完成步骤。"
          schema={opsRetryBodySchema}
          fields={[]}
          initialValues={{ version: confirming.version }}
          version={confirming.version}
          submitLabel="确认重试"
          rule="重试仍失败时登记保持失败状态，可再次重试。"
          onSubmit={async (
            values: { version: number },
            context: FormSubmissionContext,
          ) => {
            await onRetryItem(confirming.schoolId, values.version, context);
            setConfirming(null);
          }}
        />
      )}
    </section>
  );
}
