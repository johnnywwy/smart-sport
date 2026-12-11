import { Button, Spinner } from "@heroui/react";
import type { ScoreRecordListItem } from "@smart-sport/contracts";
import type { ReactNode } from "react";
import { useState } from "react";
import { ExportDialog } from "../../../../shared/components/export-dialog/ExportDialog";
import { ImportWizard } from "../../../../shared/components/import-wizard/ImportWizard";
import { useExportCapabilities } from "../../../../shared/hooks/export/use-export-capability";
import { useExportDownload } from "../../../../shared/hooks/export/use-export-download";
import { useImportCapability } from "../../../../shared/hooks/import/use-import-capability";
import { useImportWizard } from "../../../../shared/hooks/import/use-import-wizard";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { ScoreForm } from "../components/score-form/ScoreForm";
import { ScoreList } from "../components/score-list/ScoreList";
import { ScoreStandardForm } from "../components/score-standard-form/ScoreStandardForm";
import {
  initialScoreQuery,
  type ScoreScope,
  scoreExportRequest,
} from "../hooks/score-requests";
import { useScoreMutations } from "../hooks/use-score-mutations";
import { useScores } from "../hooks/use-scores";
import type { ScoreTarget } from "../score-state";
import "./ScoresPage.css";

function ScoreImportWizard({
  schoolId,
  calendar,
  onExit,
  onChanged,
}: {
  schoolId: string;
  calendar: ScoreScope["period"];
  onExit: () => void;
  onChanged: () => void;
}) {
  const wizard = useImportWizard({
    feature: "score",
    schoolId,
    calendar,
    onExit,
    onChanged,
  });
  return <ImportWizard {...wizard} />;
}

/**
 * 后台成绩页（T-225）：按当前学年学期看班级成绩表，录入/发布/标准维护
 * 都走真实接口；教师只能操作本人任教班级学生（后端收窄），不伪造数据。
 */
export function ScoresPage({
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
      <section className="scores-page">
        <header className="scores-page-header">
          <h1>成绩管理</h1>
          {schoolPicker}
        </header>
        <div
          className="scores-page-state"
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
    <ScoresWorkspace
      key={JSON.stringify([identityId, schoolId, academic.queryPeriod])}
      scope={{ identityId, schoolId, period: academic.queryPeriod }}
      schoolPicker={schoolPicker}
    />
  );
}

function ScoresWorkspace({
  scope,
  schoolPicker,
}: {
  scope: ScoreScope;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialScoreQuery);
  const [target, setTarget] = useState<ScoreTarget | null>(null);
  const [importing, setImporting] = useState(false);
  const data = useScores(scope, query);
  const mutations = useScoreMutations(scope);
  const canImport = useImportCapability(
    scope.identityId,
    scope.schoolId,
    "score",
  );
  const exportCaps = useExportCapabilities(
    scope.identityId,
    scope.schoolId,
    "score",
  );
  const exporter = useExportDownload({
    schoolId: scope.schoolId,
    request: () => scoreExportRequest(scope, query),
  });
  const page = data.list.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };
  const row =
    target &&
    target.mode !== "create-record" &&
    target.mode !== "create-standard"
      ? page.items.find((item) => item.id === target.id)
      : undefined;
  const scopeKey = JSON.stringify([scope, target]);

  const targetId =
    target &&
    target.mode !== "create-record" &&
    target.mode !== "create-standard"
      ? target.id
      : undefined;
  const reloadRow = async (): Promise<ScoreRecordListItem> => {
    const result = await data.list.refetch();
    const fresh = result.data?.items.find((item) => item.id === targetId);
    if (!fresh) throw new Error("成绩加载失败");
    return fresh;
  };

  if (importing) {
    return (
      <section className="scores-page">
        {schoolPicker ? <div>{schoolPicker}</div> : null}
        <ScoreImportWizard
          schoolId={scope.schoolId}
          calendar={scope.period}
          onExit={() => setImporting(false)}
          onChanged={() => {
            void data.list.refetch();
          }}
        />
      </section>
    );
  }

  return (
    <section className="scores-page">
      <header className="scores-page-header">
        <h1>成绩管理</h1>
        <p>
          查看任教范围内的班级成绩，录入原始成绩后由服务端按标准算分，并可发布给学生与家长。
        </p>
        {schoolPicker}
      </header>
      <ScoreList
        scopeKey={JSON.stringify(scope)}
        headingAccessory={undefined}
        data={page as never}
        query={query}
        onQueryChange={setQuery}
        status={{
          loading: data.list.isPending,
          error: data.list.isError,
          onRetry: () => void data.list.refetch(),
        }}
        canImport={canImport}
        canExport={exportCaps.canExport}
        onOpen={setTarget}
        onImport={() => setImporting(true)}
        onExport={() => exporter.setOpen(true)}
      />
      <ExportDialog
        open={exporter.open}
        label="成绩"
        canViewSensitive={false}
        includeSensitive={false}
        busy={exporter.busy}
        onIncludeSensitiveChange={() => undefined}
        onOpenChange={exporter.setOpen}
        onConfirm={() => void exporter.requestExport()}
      />
      {target?.mode === "create-standard" ? (
        <ScoreStandardForm
          scopeKey={scopeKey}
          items={data.items.data ?? []}
          disabled={data.items.isPending || data.items.isError}
          onClose={() => setTarget(null)}
          mutations={mutations}
        />
      ) : target ? (
        <ScoreForm
          scopeKey={scopeKey}
          scope={scope}
          target={target}
          items={data.items.data ?? []}
          {...(row ? { row } : {})}
          disabled={
            target.mode !== "create-record" && (!row || data.list.isPending)
          }
          onClose={() => setTarget(null)}
          mutations={mutations}
          onReload={reloadRow}
        />
      ) : null}
    </section>
  );
}
