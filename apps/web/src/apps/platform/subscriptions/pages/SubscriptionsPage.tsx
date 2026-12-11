import { Button, Spinner } from "@heroui/react";
import type { SubscriptionRequest } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SubscriptionApprovalDialog } from "../components/subscription-approval-dialog/SubscriptionApprovalDialog";
import { SubscriptionDetail } from "../components/subscription-detail/SubscriptionDetail";
import { SubscriptionList } from "../components/subscription-list/SubscriptionList";
import { SubscriptionPendingDetail } from "../components/subscription-pending-detail/SubscriptionPendingDetail";
import { SubscriptionRequestForm } from "../components/subscription-request-form/SubscriptionRequestForm";
import { tenantDetailOptions } from "../hooks/tenant-requests";
import { useSubscriptionMutations } from "../hooks/use-subscription-mutations";
import { useSubscriptions } from "../hooks/use-subscriptions";
import "./SubscriptionsPage.css";

export function SubscriptionsPage({ identityId }: { identityId: string }) {
  const data = useSubscriptions(identityId);
  const mutations = useSubscriptionMutations(identityId);
  const [requestType, setRequestType] = useState<"renew" | "change" | null>(
    null,
  );
  const [deciding, setDeciding] = useState<{
    mode: "approve" | "reject";
    row: SubscriptionRequest;
  } | null>(null);
  const schoolId = data.schoolId;
  const tenantQuery = useQuery(tenantDetailOptions(identityId, schoolId));

  if (schoolId) {
    if (data.detail.isPending || data.requests.isPending)
      return (
        <div className="subscription-page-state" role="status">
          <Spinner />
          <p>正在加载服务与应用…</p>
        </div>
      );
    if (
      data.detail.isError &&
      data.requests.data &&
      data.requests.data.items.length > 0
    ) {
      const pendingSchoolName =
        data.requests.data.items[0]?.schoolName ?? "学校";
      return (
        <>
          <SubscriptionPendingDetail
            schoolId={schoolId}
            schoolName={pendingSchoolName}
            requests={data.requests.data.items}
            onBack={data.back}
            onRefresh={() => {
              void data.refresh();
            }}
            onApprove={(row) => setDeciding({ mode: "approve", row })}
            onReject={(row) => setDeciding({ mode: "reject", row })}
          />
          {deciding && (
            <SubscriptionApprovalDialog
              mode={deciding.mode}
              identityId={identityId}
              schoolId={schoolId}
              row={deciding.row}
              onClose={() => setDeciding(null)}
              onApprove={async (values, context) => {
                await mutations.approve(
                  schoolId,
                  deciding.row.id,
                  values,
                  context,
                );
                setDeciding(null);
              }}
              onReject={async (values, context) => {
                await mutations.reject(
                  schoolId,
                  deciding.row.id,
                  values,
                  context,
                );
                setDeciding(null);
              }}
            />
          )}
        </>
      );
    }
    if (data.detail.isError || !data.detail.data)
      return (
        <div className="subscription-page-state" role="alert">
          <h2>服务信息加载失败</h2>
          <p>学校不存在、无权查看或网络连接异常，请返回列表重试。</p>
          <Button
            variant="secondary"
            onPress={() => {
              void data.detail.refetch();
            }}
          >
            重新加载
          </Button>
          <Button variant="secondary" onPress={data.back}>
            返回服务列表
          </Button>
        </div>
      );
    return (
      <>
        <SubscriptionDetail
          identityId={identityId}
          schoolId={schoolId}
          tenant={tenantQuery.data}
          tenantLoading={tenantQuery.isPending}
          tenantError={tenantQuery.isError}
          onTenantRetry={() => {
            void tenantQuery.refetch();
          }}
          detail={data.detail.data}
          requests={data.requests.data?.items ?? []}
          options={data.capabilities.data}
          onBack={data.back}
          onRefresh={() => {
            void data.refresh();
          }}
          onRequest={(type) => setRequestType(type)}
          onApprove={(row) => setDeciding({ mode: "approve", row })}
          onReject={(row) => setDeciding({ mode: "reject", row })}
        />
        {requestType && (
          <SubscriptionRequestForm
            identityId={identityId}
            schoolId={schoolId}
            detail={data.detail.data}
            initialType={requestType}
            onClose={() => setRequestType(null)}
            onSubmit={async (values, context) => {
              await mutations.create(schoolId, values, context);
              setRequestType(null);
            }}
          />
        )}
        {deciding && (
          <SubscriptionApprovalDialog
            mode={deciding.mode}
            identityId={identityId}
            schoolId={schoolId}
            row={deciding.row}
            onClose={() => setDeciding(null)}
            onApprove={async (values, context) => {
              await mutations.approve(
                schoolId,
                deciding.row.id,
                values,
                context,
              );
              setDeciding(null);
            }}
            onReject={async (values, context) => {
              await mutations.reject(
                schoolId,
                deciding.row.id,
                values,
                context,
              );
              setDeciding(null);
            }}
          />
        )}
      </>
    );
  }

  return (
    <SubscriptionList
      identityId={identityId}
      data={data.list.data?.items}
      total={data.list.data?.total ?? 0}
      query={data.query}
      onQueryChange={data.setQuery}
      onOpen={(row) => data.open(row.schoolId)}
      status={{
        loading: data.list.isPending,
        error: data.list.isError,
        onRetry: () => {
          void data.list.refetch();
        },
      }}
    />
  );
}
