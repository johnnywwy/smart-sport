import { Button, Spinner } from "@heroui/react";
import type { TeachingClass } from "@smart-sport/contracts";
import { type ReactNode, useState } from "react";
import { ExportDialog } from "../../../../shared/components/export-dialog/ExportDialog";
import { ImportWizard } from "../../../../shared/components/import-wizard/ImportWizard";
import { useExportCapabilities } from "../../../../shared/hooks/export/use-export-capability";
import { useExportDownload } from "../../../../shared/hooks/export/use-export-download";
import { useImportCapability } from "../../../../shared/hooks/import/use-import-capability";
import { useImportWizard } from "../../../../shared/hooks/import/use-import-wizard";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { TeachingClassForm } from "../components/teaching-class-form/TeachingClassForm";
import { TeachingClassList } from "../components/teaching-class-list/TeachingClassList";
import { TeachingClassStudentsDialog } from "../components/teaching-class-students-dialog/TeachingClassStudentsDialog";
import {
  initialTeachingClassQuery,
  type TeachingClassScope,
  teachingClassExportRequest,
} from "../hooks/teaching-class-requests";
import { useTeachingClassMutations } from "../hooks/use-teaching-class-mutations";
import { useTeachingClasses } from "../hooks/use-teaching-classes";
import type { TeachingClassTarget } from "../teaching-class-state";
import "./TeachingClassesPage.css";

function TeachingClassImportWizard({
  schoolId,
  calendar,
  onExit,
  onChanged,
}: {
  schoolId: string;
  calendar: TeachingClassScope["period"];
  onExit: () => void;
  onChanged: () => void;
}) {
  const wizard = useImportWizard({
    feature: "teaching-class",
    schoolId,
    calendar,
    onExit,
    onChanged,
  });
  return <ImportWizard {...wizard} />;
}

export function TeachingClassesPage({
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
      <section className="teaching-classes-page">
        <header className="teaching-classes-heading">
          <h1>教学班管理</h1>
          {schoolPicker}
        </header>
        <div
          className="teaching-classes-state"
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
    <TeachingClassWorkspace
      key={JSON.stringify([identityId, schoolId, academic.queryPeriod])}
      scope={{ identityId, schoolId, period: academic.queryPeriod }}
      schoolPicker={schoolPicker}
    />
  );
}

function TeachingClassWorkspace({
  scope,
  schoolPicker,
}: {
  scope: TeachingClassScope;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialTeachingClassQuery);
  const [target, setTarget] = useState<TeachingClassTarget | null>(null);
  const [rosterTarget, setRosterTarget] = useState<TeachingClass | null>(null);
  const [importing, setImporting] = useState(false);
  const data = useTeachingClasses(scope, query);
  const mutations = useTeachingClassMutations(scope);
  const canImport = useImportCapability(
    scope.identityId,
    scope.schoolId,
    "teaching-class",
  );
  const exportCaps = useExportCapabilities(
    scope.identityId,
    scope.schoolId,
    "teaching-class",
  );
  const exporter = useExportDownload({
    schoolId: scope.schoolId,
    request: () => teachingClassExportRequest(scope, query),
  });
  const page = data.list.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };
  if (importing) {
    return (
      <section className="teaching-classes-page">
        {schoolPicker && (
          <div className="teaching-classes-import-picker">{schoolPicker}</div>
        )}
        <TeachingClassImportWizard
          schoolId={scope.schoolId}
          calendar={scope.period}
          onExit={() => setImporting(false)}
          onChanged={() => {
            void data.list.refetch();
            void data.capabilities.refetch();
          }}
        />
      </section>
    );
  }
  return (
    <section className="teaching-classes-page">
      <TeachingClassList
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
        canImport={canImport}
        canExport={exportCaps.canExport}
        onOpen={setTarget}
        onManageStudents={setRosterTarget}
        onRestore={(id, version) => {
          void mutations.restore(
            id,
            { version },
            {
              idempotencyKey: crypto.randomUUID(),
              signal: new AbortController().signal,
            },
          );
        }}
        onImport={() => setImporting(true)}
        onExport={() => exporter.setOpen(true)}
      />
      <ExportDialog
        open={exporter.open}
        label="教学班"
        canViewSensitive={false}
        includeSensitive={false}
        busy={exporter.busy}
        onIncludeSensitiveChange={() => undefined}
        onOpenChange={exporter.setOpen}
        onConfirm={() => void exporter.requestExport()}
      />
      {target && (
        <TeachingClassForm
          scope={scope}
          scopeKey={JSON.stringify([
            scope,
            target.mode,
            target.mode === "create" ? "create" : target.row.id,
          ])}
          target={target}
          mutations={mutations}
          onClose={() => setTarget(null)}
        />
      )}
      {rosterTarget && (
        <TeachingClassStudentsDialog
          teachingClass={rosterTarget}
          scope={scope}
          mutations={mutations}
          onClose={() => setRosterTarget(null)}
        />
      )}
    </section>
  );
}
