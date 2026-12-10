import { Button } from "@heroui/react";
import type { SubscriptionRequest } from "@smart-sport/contracts";
import {
  formatShanghaiDate,
  formatShanghaiDateTime,
  subscriptionRequestStatusNames,
  subscriptionRequestTypeNames,
} from "../../subscription-state";
import "./SubscriptionPendingDetail.css";

export function SubscriptionPendingDetail({
  schoolId,
  schoolName,
  requests,
  onBack,
  onRefresh,
  onApprove,
  onReject,
}: {
  schoolId: string;
  schoolName: string;
  requests: readonly SubscriptionRequest[];
  onBack: () => void;
  onRefresh: () => void;
  onApprove: (row: SubscriptionRequest) => void;
  onReject: (row: SubscriptionRequest) => void;
}) {
  return (
    <div className="subscription-pending-detail">
      <header className="subscription-pending-header">
        <div>
          <Button variant="ghost" onPress={onBack}>
            返回列表
          </Button>
          <h1>{schoolName} · 服务与应用</h1>
          <p>该学校尚未开通服务，当前申请审核通过后才会创建正式服务。</p>
        </div>
        <Button variant="secondary" onPress={onRefresh}>
          刷新
        </Button>
      </header>
      <section className="subscription-pending-panel">
        <h2>申请与审核</h2>
        {requests.length === 0 ? (
          <p>还没有申请记录。</p>
        ) : (
          <ul className="subscription-pending-requests">
            {requests.map((row) => (
              <li key={row.id}>
                <div className="subscription-pending-request-main">
                  <strong>
                    {subscriptionRequestTypeNames[row.type]} · {row.no}
                  </strong>
                  <span>{subscriptionRequestStatusNames[row.status]}</span>
                </div>
                <p>
                  {formatShanghaiDate(row.serviceStart)} 至{" "}
                  {formatShanghaiDate(row.serviceEnd)} · 合同{" "}
                  {row.contractNo ?? "试用"} · 提交人{" "}
                  {row.requesterName ?? "未知"}
                </p>
                <p>
                  提交于 {formatShanghaiDateTime(row.createdAt)}
                  {row.comment ? ` · 处理意见：${row.comment}` : ""}
                </p>
                {row.allowedActions.length > 0 && (
                  <div className="subscription-pending-actions">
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
        <p className="subscription-pending-id">学校：{schoolId}</p>
      </section>
    </div>
  );
}
