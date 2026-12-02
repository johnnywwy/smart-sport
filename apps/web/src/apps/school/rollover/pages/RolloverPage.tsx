import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { RolloverFlow } from "../components/rollover-flow/RolloverFlow";
import { RolloverOverview } from "../components/rollover-overview/RolloverOverview";
import { RolloverResult } from "../components/rollover-result/RolloverResult";
import { RolloverStatus } from "../components/rollover-status/RolloverStatus";
import { RolloverUndoDialog } from "../components/rollover-undo-dialog/RolloverUndoDialog";
import { useRollover, useRolloverPreview } from "../hooks/use-rollover";
import { useRolloverMutations } from "../hooks/use-rollover-mutations";
import { defaultRolloverOptions, type RolloverScope } from "../rollover-state";
import "./RolloverPage.css";

export function RolloverPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  const scope = useMemo<RolloverScope>(
    () => ({ identityId, schoolId }),
    [identityId, schoolId],
  );
  const view = useRollover(scope);
  const baselineOptions = useMemo(defaultRolloverOptions, []);
  const baselinePreview = useRolloverPreview(scope, baselineOptions);
  const mutations = useRolloverMutations(scope);
  const [flowing, setFlowing] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);

  if (view.isPending) {
    return (
      <section className="rollover-page">
        <header className="rollover-page-heading">
          <h1>学年升级</h1>
          {schoolPicker}
        </header>
        <RolloverStatus loading message="正在加载学年升级状态…" />
      </section>
    );
  }
  if (view.isError || !view.data) {
    return (
      <section className="rollover-page">
        <header className="rollover-page-heading">
          <h1>学年升级</h1>
          {schoolPicker}
        </header>
        <RolloverStatus
          message="学年升级状态加载失败。"
          onRetry={() => void view.refetch()}
        />
      </section>
    );
  }

  const data = view.data;
  const status = data.rollover?.status ?? null;

  if (flowing) {
    return (
      <section className="rollover-page">
        {schoolPicker && (
          <div className="rollover-page-picker">{schoolPicker}</div>
        )}
        <RolloverFlow
          scope={scope}
          view={data}
          onExit={() => setFlowing(false)}
          onSubmitted={() => setFlowing(false)}
        />
      </section>
    );
  }

  if (status === "pending" || status === "running" || status === "undoing") {
    return (
      <section className="rollover-page">
        <header className="rollover-page-heading">
          <h1>学年升级</h1>
          {schoolPicker}
        </header>
        <RolloverStatus
          loading
          message={
            status === "undoing"
              ? "撤回正在后台进行，完成后会恢复升级前的状态。"
              : "升级正在后台进行，完成后会自动显示结果。"
          }
        />
      </section>
    );
  }

  if (status === "done") {
    return (
      <section className="rollover-page">
        {schoolPicker && (
          <div className="rollover-page-picker">{schoolPicker}</div>
        )}
        <RolloverResult view={data} onUndo={() => setUndoOpen(true)} />
        {undoOpen && data.rollover && (
          <RolloverUndoDialog
            rollover={data.rollover}
            mutations={mutations}
            onClose={() => setUndoOpen(false)}
          />
        )}
      </section>
    );
  }

  return (
    <section className="rollover-page">
      {schoolPicker && (
        <div className="rollover-page-picker">{schoolPicker}</div>
      )}
      <RolloverOverview
        view={data}
        preview={baselinePreview.data}
        onStart={() => setFlowing(true)}
      />
    </section>
  );
}
