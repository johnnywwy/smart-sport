import { Button, Spinner } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { TransferDecisionDialog } from "../components/transfer-decision/TransferDecisionDialog";
import { TransferFlow } from "../components/transfer-flow/TransferFlow";
import { TransferList } from "../components/transfer-list/TransferList";
import {
  initialTransferQuery,
  type TransferScope,
  transferDocumentTypesOptions,
} from "../hooks/transfers-requests";
import { useTransferFlow } from "../hooks/use-transfer-flow";
import { useTransferMutations } from "../hooks/use-transfer-mutations";
import { useTransferClassOptions, useTransfers } from "../hooks/use-transfers";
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
      schoolPicker={schoolPicker}
    />
  );
}

function TransferWorkspace({
  scope,
  schoolPicker,
}: {
  scope: TransferScope;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialTransferQuery);
  const [target, setTarget] = useState<TransferTarget | null>(null);
  const [flowing, setFlowing] = useState(false);
  const data = useTransfers(scope, query);
  const classOptions = useTransferClassOptions(scope);
  const documentTypes = useQuery(transferDocumentTypesOptions(scope));
  const mutations = useTransferMutations(scope);
  const flow = useTransferFlow(scope);
  const page = data.list.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };

  if (flowing) {
    return (
      <section className="transfers-page">
        {schoolPicker && (
          <div className="transfers-flow-picker">{schoolPicker}</div>
        )}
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
      <TransferList
        scopeKey={JSON.stringify(scope)}
        headingAccessory={schoolPicker}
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
      {target && (
        <TransferDecisionDialog
          scope={scope}
          scopeKey={JSON.stringify([scope, target.mode, target.row.id])}
          target={target}
          mutations={mutations}
          onClose={() => setTarget(null)}
        />
      )}
    </section>
  );
}
