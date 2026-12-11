import { Button, Chip } from "@heroui/react";
import type {
  SubscriptionDetail as SubscriptionDetailData,
  SubscriptionRequest,
  SubscriptionRequestOptions,
  Tenant,
} from "@smart-sport/contracts";
import {
  formatShanghaiDate,
  formatShanghaiDateTime,
  subscriptionRequestStatusNames,
  subscriptionRequestTypeNames,
  subscriptionStatusNames,
} from "../../subscription-state";
import { TenantLifecyclePanel } from "../tenant-lifecycle/TenantLifecyclePanel";
import "./SubscriptionDetail.css";

const logActionNames: Record<string, string> = {
  initialize: "开通服务",
  status_changed: "状态变更",
  request_approved: "审核通过",
};

export function SubscriptionDetail({
  identityId,
  schoolId,
  detail,
  requests,
  options,
  onBack,
  onRefresh,
  onRequest,
  onApprove,
  onReject,
  tenant,
  tenantLoading,
  tenantError,
  onTenantRetry,
}: {
  identityId: string;
  schoolId: string;
  detail: SubscriptionDetailData;
  requests: readonly SubscriptionRequest[];
  options: SubscriptionRequestOptions | undefined;
  onBack: () => void;
  onRefresh: () => void;
  onRequest: (type: "renew" | "change") => void;
  onApprove: (row: SubscriptionRequest) => void;
  onReject: (row: SubscriptionRequest) => void;
  tenant: Tenant | undefined;
  tenantLoading: boolean;
  tenantError: boolean;
  onTenantRetry: () => void;
}) {
  return (
    <div className="subscription-detail">
      <header className="subscription-detail-header">
        <div className="subscription-detail-title">
          <Button variant="ghost" onPress={onBack}>
            返回列表
          </Button>
          <h1>{detail.schoolName} · 服务与应用</h1>
          <p>
            服务编号 {detail.no} ·{" "}
            <span
              className="subscription-detail-status"
              data-status={detail.status}
            >
              {subscriptionStatusNames[detail.status]}
            </span>
          </p>
        </div>
        <div className="subscription-detail-actions">
          {options?.canCreate && (
            <Button onPress={() => onRequest("renew")}>提交续约申请</Button>
          )}
          <Button variant="secondary" onPress={onRefresh}>
            刷新
          </Button>
        </div>
      </header>

      <section className="subscription-detail-panel">
        <h2>服务信息</h2>
        <dl className="subscription-detail-grid">
          <div>
            <dt>合同编号</dt>
            <dd>{detail.contractNo ?? "试用（未签合同）"}</dd>
          </div>
          <div>
            <dt>服务期</dt>
            <dd>
              {formatShanghaiDate(detail.serviceStart)} 至{" "}
              {formatShanghaiDate(detail.serviceEnd)}
            </dd>
          </div>
          <div>
            <dt>宽限期</dt>
            <dd>
              {detail.graceDays} 天（宽限至{" "}
              {formatShanghaiDate(detail.graceEnd)}）
            </dd>
          </div>
          <div>
            <dt>负责销售</dt>
            <dd>{detail.salesName ?? "未指定"}</dd>
          </div>
        </dl>
      </section>

      <TenantLifecyclePanel
        identityId={identityId}
        schoolId={schoolId}
        tenant={tenant}
        loading={tenantLoading}
        error={tenantError}
        onRetry={onTenantRetry}
      />

      <section className="subscription-detail-panel">
        <h2>已开通应用</h2>
        <div className="subscription-detail-apps">
          {detail.apps.map((app) => (
            <Chip key={app.code} variant="soft">
              <Chip.Label>
                {app.name} · {formatShanghaiDate(app.endDate)}
              </Chip.Label>
            </Chip>
          ))}
        </div>
        <p className="subscription-detail-hint">
          基础应用随服务期自动开通；应用未开通或已过期时，对应菜单和接口会立即关闭。
        </p>
      </section>

      <section className="subscription-detail-panel">
        <h2>申请与审核</h2>
        {requests.length === 0 ? (
          <p className="subscription-detail-hint">
            还没有申请记录；需要变更服务期或应用时，从右上角提交申请。
          </p>
        ) : (
          <ul className="subscription-detail-requests">
            {requests.map((row) => (
              <li key={row.id}>
                <div className="subscription-detail-request-main">
                  <strong>
                    {subscriptionRequestTypeNames[row.type]} · {row.no}
                  </strong>
                  <span
                    className="subscription-detail-request-status"
                    data-status={row.status}
                  >
                    {subscriptionRequestStatusNames[row.status]}
                  </span>
                </div>
                <p>
                  {formatShanghaiDate(row.serviceStart)} 至{" "}
                  {formatShanghaiDate(row.serviceEnd)} · 合同{" "}
                  {row.contractNo ?? "试用"} · 提交人{" "}
                  {row.requesterName ?? "未知"}
                </p>
                <p className="subscription-detail-hint">
                  提交于 {formatShanghaiDateTime(row.createdAt)}
                  {row.comment ? ` · 处理意见：${row.comment}` : ""}
                </p>
                {row.allowedActions.length > 0 && (
                  <div className="subscription-detail-request-actions">
                    <Button size="sm" onPress={() => onApprove(row)}>
                      通过
                    </Button>
                    <Button
                      size="sm"
                      variant="danger-soft"
                      onPress={() => onReject(row)}
                    >
                      驳回
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {options && !options.canCreate && (
          <p className="subscription-detail-hint">
            当前身份可以查看和审核，但不能提交申请。
          </p>
        )}
      </section>

      <section className="subscription-detail-panel">
        <h2>变更历史</h2>
        <ul className="subscription-detail-history">
          {[...detail.history].reverse().map((log) => (
            <li key={log.id}>
              <span>{logActionNames[log.action] ?? log.action}</span>
              <span>
                {subscriptionStatusNames[log.status]} ·{" "}
                {formatShanghaiDate(log.serviceStart)} 至{" "}
                {formatShanghaiDate(log.serviceEnd)}
              </span>
              <time>{formatShanghaiDateTime(log.createdAt)}</time>
            </li>
          ))}
        </ul>
        <p className="subscription-detail-hint">当前查看：{schoolId}</p>
      </section>
    </div>
  );
}
