import { Button, Spinner, Tabs } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { PromotionDecisionDialog } from "../components/promotion-decision/PromotionDecisionDialog";
import { PromotionList } from "../components/promotion-list/PromotionList";
import { TransferDecisionDialog } from "../components/transfer-decision/TransferDecisionDialog";
import { TransferFlow } from "../components/transfer-flow/TransferFlow";
import { TransferList } from "../components/transfer-list/TransferList";
import {
  initialTransferQuery,
  type TransferScope,
  transferDocumentTypesOptions,
} from "../hooks/transfers-requests";
import { usePromotionMutations } from "../hooks/use-promotion-mutations";
import { usePromotions } from "../hooks/use-promotions";
import { useTransferFlow } from "../hooks/use-transfer-flow";
import { useTransferMutations } from "../hooks/use-transfer-mutations";
import { useTransferClassOptions, useTransfers } from "../hooks/use-transfers";
import type { PromotionTarget } from "../promotion-state";
import type { TransferTarget } from "../transfers-state";
import "./TransfersPage.css";

export function TransfersPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  const academic = useAcademicSelection(identityId);
  if (
    academic.status.loading ||
    academic.status.error ||
    !academic.queryPeriod
  ) {
    return (
      <section className="transfers-page">
        <header className="transfers-heading">
          <h1>转学管理</h1>
          {schoolPicker}
        </header>
        <div
          className="transfers-state"
          role={academic.status.error ? "alert" : "status"}
        >
          {academic.status.loading ? (
            <>
              <Spinner size="sm" /> 正在加载学年学期…
            </>
          ) : academic.status.error ? (
            <>
              <span>学年学期加载失败。</span>
              <Button variant="secondary" onPress={academic.status.retry}>
                重试
              </Button>
            </>
          ) : (
            "尚未设置当前学年学期，请先由管理员配置。"
          )}
        </div>
      </section>
    );
  }
  return (
    <TransferWorkspace
      key={JSON.stringify([identityId, schoolId, academic.queryPeriod])}
      scope={{ identityId, schoolId, period: academic.queryPeriod }}
    />
  );
}

function TransferWorkspace({ scope }: { scope: TransferScope }) {
  const [query, setQuery] = useState(initialTransferQuery);
  const [promotionQuery, setPromotionQuery] = useState(initialTransferQuery);
  const [target, setTarget] = useState<TransferTarget | null>(null);
  const [promotionTarget, setPromotionTarget] =
    useState<PromotionTarget | null>(null);
  const [flowing, setFlowing] = useState(false);
  const data = useTransfers(scope, query);
  const promotionData = usePromotions(scope, promotionQuery);
  const classOptions = useTransferClassOptions(scope);
  const documentTypes = useQuery(transferDocumentTypesOptions(scope));
  const mutations = useTransferMutations(scope);
  const promotionMutations = usePromotionMutations(scope);
  const flow = useTransferFlow(scope);
  const page = data.list.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };
  const promotionPage = promotionData.list.data ?? {
    items: [],
    total: 0,
    page: promotionQuery.page,
    pageSize: promotionQuery.pageSize,
  };

  const [activeTab, setActiveTab] = useState<"transfers" | "promotions">(
    "transfers",
  );
  if (flowing) {
    return (
      <section className="transfers-page">
        <TransferFlow
          flow={flow}
          classOptions={classOptions.data ?? []}
          documentTypes={
            documentTypes.data ?? [
              { value: "resident_id", label: "居民身份证" },
            ]
          }
          onExit={() => setFlowing(false)}
        />
      </section>
    );
  }

  return (
    <section className="transfers-page">
      <header className="transfers-heading">
        <h1>转学管理</h1>
      </header>
      <Tabs
        selectedKey={activeTab}
        onSelectionChange={(key) =>
          setActiveTab(key === "promotions" ? "promotions" : "transfers")
        }
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="转学管理视图">
            <Tabs.Tab id="transfers">
              转学申请
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="promotions">
              升学衔接
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="transfers">
          <TransferList
            scopeKey={JSON.stringify(scope)}
            data={page}
            query={query}
            onQueryChange={setQuery}
            status={{
              loading: data.list.isPending,
              error: data.list.isError,
              onRetry: () => void data.list.refetch(),
            }}
            canCreate={data.capabilities.data?.canCreate ?? false}
            onCreate={() => {
              flow.restart();
              setFlowing(true);
            }}
            onOpen={setTarget}
          />
        </Tabs.Panel>
        <Tabs.Panel id="promotions">
          <PromotionList
            scopeKey={JSON.stringify([scope, "promotions"])}
            data={promotionPage}
            query={promotionQuery}
            onQueryChange={setPromotionQuery}
            status={{
              loading: promotionData.list.isPending,
              error: promotionData.list.isError,
              onRetry: () => void promotionData.list.refetch(),
            }}
            onOpen={setPromotionTarget}
          />
        </Tabs.Panel>
      </Tabs>
      {target && (
        <TransferDecisionDialog
          scope={scope}
          scopeKey={JSON.stringify([scope, target.mode, target.row.id])}
          target={target}
          mutations={mutations}
          onClose={() => setTarget(null)}
        />
      )}
      {promotionTarget && (
        <PromotionDecisionDialog
          scope={scope}
          scopeKey={JSON.stringify([
            scope,
            promotionTarget.mode,
            promotionTarget.row.id,
          ])}
          target={promotionTarget}
          classOptions={classOptions.data ?? []}
          mutations={promotionMutations}
          onClose={() => setPromotionTarget(null)}
        />
      )}
    </section>
  );
}
