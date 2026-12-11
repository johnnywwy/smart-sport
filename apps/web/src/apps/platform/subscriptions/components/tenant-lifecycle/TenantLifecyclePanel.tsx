import { Button, Spinner } from "@heroui/react";
import type { Tenant, TenantStatus } from "@smart-sport/contracts";
import { tenantVersionSchema } from "@smart-sport/contracts";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { useTenantMutations } from "../../hooks/use-tenant-mutations";
import "./TenantLifecyclePanel.css";

const statusNames: Record<TenantStatus, string> = {
  provisioning: "开通中",
  active: "使用中",
  failed: "开通失败",
  suspended: "已停用",
  archived: "已归档",
  destroyed: "已销毁",
};

export function TenantLifecyclePanel({
  identityId,
  schoolId,
  tenant,
  loading,
  error,
  onRetry,
}: {
  identityId: string;
  schoolId: string;
  tenant: Tenant | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const mutations = useTenantMutations(identityId, schoolId);
  const [confirming, setConfirming] = useState<"archive" | "destroy" | null>(
    null,
  );
  const [exporting, setExporting] = useState(false);

  if (loading)
    return (
      <section className="tenant-lifecycle-panel" role="status">
        <h2>学校库</h2>
        <div className="tenant-lifecycle-state">
          <Spinner size="sm" />
          <p>正在加载学校库状态…</p>
        </div>
      </section>
    );
  if (error || !tenant)
    return (
      <section className="tenant-lifecycle-panel" role="alert">
        <h2>学校库</h2>
        <div className="tenant-lifecycle-state">
          <p>学校库状态加载失败，可能是学校尚未开通学校库或无权查看。</p>
          <Button size="sm" variant="secondary" onPress={onRetry}>
            重新加载
          </Button>
        </div>
      </section>
    );

  const can = (action: Tenant["allowedActions"][number]) =>
    tenant.allowedActions.includes(action);

  async function runExport() {
    if (exporting) return;
    setExporting(true);
    try {
      await mutations.exportSchool({
        idempotencyKey: `${identityId}:${schoolId}:export:${Date.now()}`,
        signal: new AbortController().signal,
      });
    } catch {
      // 统一错误提示已由请求层展示，面板保持当前状态。
    } finally {
      setExporting(false);
    }
  }

  const summaries: Record<
    "archive" | "destroy",
    { title: string; rule: string; submit: string }
  > = {
    archive: {
      title: "归档学校库",
      rule: "归档后学校不可访问，数据完整保留；归档后仍可再次全量导出。",
      submit: "确认归档",
    },
    destroy: {
      title: "销毁学校库",
      rule: "销毁将删除学校 schema 且不可恢复；执行前必须已有他人确认交付的全量导出。请确认导出包已妥善保存。",
      submit: "确认销毁",
    },
  };

  return (
    <section className="tenant-lifecycle-panel">
      <header className="tenant-lifecycle-header">
        <h2>学校库</h2>
        <div className="tenant-lifecycle-actions">
          {can("export") && (
            <Button
              size="sm"
              variant="secondary"
              isDisabled={exporting}
              onPress={() => void runExport()}
            >
              {exporting ? "登记中…" : "全量导出"}
            </Button>
          )}
          {can("archive") && (
            <Button
              size="sm"
              variant="danger-soft"
              onPress={() => setConfirming("archive")}
            >
              归档
            </Button>
          )}
          {can("destroy") && (
            <Button
              size="sm"
              variant="danger"
              onPress={() => setConfirming("destroy")}
            >
              销毁
            </Button>
          )}
        </div>
      </header>
      <dl className="tenant-lifecycle-grid">
        <div>
          <dt>库状态</dt>
          <dd>
            <span
              className="tenant-lifecycle-status"
              data-status={tenant.status}
            >
              {statusNames[tenant.status]}
            </span>
          </dd>
        </div>
        <div>
          <dt>Schema 版本</dt>
          <dd>{tenant.schemaVersion}</dd>
        </div>
        <div>
          <dt>数据源</dt>
          <dd>{tenant.datasource}</dd>
        </div>
        <div>
          <dt>导出交付确认</dt>
          <dd>{tenant.deliveryConfirmed ? "已确认交付" : "未确认"}</dd>
        </div>
      </dl>
      <p className="tenant-lifecycle-hint">
        全量导出在任务中心生成压缩包，文件保留 24
        小时；销毁前必须由另一位有权人员在待办中确认交付，导出发起人不能自审或自行销毁。
        {tenant.status === "destroyed" &&
          "学校库已销毁，仅保留登记与审计记录。"}
      </p>
      {confirming && (
        <FormDialog
          isOpen
          scopeKey={`${identityId}:${schoolId}:${confirming}:${tenant.version}`}
          dialogClassName="tenant-lifecycle-dialog"
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title={summaries[confirming].title}
          description="此操作不可逆，请确认后继续。"
          schema={tenantVersionSchema}
          fields={[]}
          initialValues={{ version: tenant.version }}
          version={tenant.version}
          submitLabel={summaries[confirming].submit}
          rule={summaries[confirming].rule}
          onSubmit={async (
            values: { version: number },
            context: FormSubmissionContext,
          ) => {
            if (confirming === "archive")
              await mutations.archive(values.version, context);
            else await mutations.destroy(values.version, context);
            setConfirming(null);
          }}
        />
      )}
    </section>
  );
}
