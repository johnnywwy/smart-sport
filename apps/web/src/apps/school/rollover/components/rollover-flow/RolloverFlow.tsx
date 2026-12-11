import { Button } from "@heroui/react";
import type { RolloverView } from "@smart-sport/contracts";
import { useState } from "react";
import { useNavigate } from "react-router";
import { StepFlow } from "../../../../../shared/components/step-flow/StepFlow";
import { ApiError } from "../../../../../shared/errors/api-error";
import { useAcademicSelection } from "../../../../../shared/hooks/use-academic-selection";
import { useApiEvents } from "../../../../../shared/stores/api-events";
import { useRolloverStudents } from "../../hooks/use-rollover";
import { useRolloverFlow } from "../../hooks/use-rollover-flow";
import { useRolloverMutations } from "../../hooks/use-rollover-mutations";
import {
  buildRolloverChecks,
  type RolloverScope,
  rolloverSteps,
} from "../../rollover-state";
import { RolloverAssignments } from "../rollover-assignments/RolloverAssignments";
import { RolloverChecks } from "../rollover-checks/RolloverChecks";
import { RolloverConfirm } from "../rollover-confirm/RolloverConfirm";
import { RolloverGraduation } from "../rollover-graduation/RolloverGraduation";
import { RolloverPreview } from "../rollover-preview/RolloverPreview";
import { RolloverRetainedDialog } from "../rollover-retained-dialog/RolloverRetainedDialog";
import "./RolloverFlow.css";

const nextLabels = [
  "下一步：升年级",
  "下一步：办理毕业",
  "下一步：任课安排",
  "下一步：确认并升级",
] as const;

export function RolloverFlow({
  scope,
  view,
  onExit,
  onSubmitted,
}: {
  scope: RolloverScope;
  view: RolloverView;
  onExit: () => void;
  onSubmitted: () => void;
}) {
  const navigate = useNavigate();
  const flow = useRolloverFlow(scope);
  const mutations = useRolloverMutations(scope);
  const academic = useAcademicSelection(scope.identityId);
  const students = useRolloverStudents(scope, academic.queryPeriod);
  const [retainedOpen, setRetainedOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const checks = flow.preview.data?.checks ?? view.checks;
  const checkItems = buildRolloverChecks({
    targetAcademicYearId: view.targetAcademicYearId,
    targetAcademicYearName: view.targetAcademicYearName,
    checks,
  });

  const submit = async () => {
    setPending(true);
    const controller = new AbortController();
    try {
      await mutations.run(
        { options: flow.options },
        { idempotencyKey: crypto.randomUUID(), signal: controller.signal },
      );
      onSubmitted();
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        const first = Object.entries(error.fields).find(
          (entry): entry is [string, string[]] => Array.isArray(entry[1]),
        )?.[1]?.[0];
        useApiEvents.getState().notifyError(first ?? error.message);
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="rollover-flow">
      <header className="rollover-flow-heading">
        <div>
          <h1>学年升级</h1>
          <p>
            从 {view.currentAcademicYearName ?? "当前学年"} 升到{" "}
            {view.targetAcademicYearName ?? "下一学年"}
            。确认之前不会改动任何数据。
          </p>
        </div>
        <Button variant="ghost" onPress={onExit}>
          暂时不升，返回
        </Button>
      </header>
      <StepFlow
        steps={rolloverSteps}
        current={flow.step}
        columns={rolloverSteps.length}
      >
        <div className="rollover-flow-panel">
          {flow.step === 1 && (
            <RolloverChecks items={checkItems} onNavigate={navigate} />
          )}
          {flow.step === 2 && (
            <RolloverPreview
              preview={flow.preview.data}
              loading={flow.preview.isPending}
              error={flow.preview.isError}
              onRetry={() => void flow.preview.refetch()}
              onAdd={() => setRetainedOpen(true)}
              onRemove={flow.removeRetained}
            />
          )}
          {flow.step === 3 && (
            <RolloverGraduation
              value={flow.options.graduation}
              graduating={flow.preview.data?.totals.graduating ?? 0}
              onChange={flow.setGraduation}
            />
          )}
          {flow.step === 4 && (
            <RolloverAssignments
              value={flow.options.assignments}
              onChange={flow.setAssignments}
            />
          )}
          {flow.step === 5 && (
            <RolloverConfirm
              targetYearName={view.targetAcademicYearName}
              preview={flow.preview.data}
              options={flow.options}
              pending={pending}
              onSubmit={() => void submit()}
            />
          )}
        </div>
      </StepFlow>
      <div className="rollover-flow-footer">
        <Button
          variant="secondary"
          isDisabled={flow.step === 1}
          onPress={flow.back}
        >
          上一步
        </Button>
        {flow.step < flow.lastStep && (
          <Button onPress={flow.next}>
            {nextLabels[flow.step - 1] ?? "下一步"}
          </Button>
        )}
      </div>
      <RolloverRetainedDialog
        isOpen={retainedOpen}
        students={students.data ?? []}
        loading={students.isPending}
        excluded={flow.options.retained.map((item) => item.studentId)}
        onOpenChange={setRetainedOpen}
        onSubmit={flow.addRetained}
      />
    </section>
  );
}
