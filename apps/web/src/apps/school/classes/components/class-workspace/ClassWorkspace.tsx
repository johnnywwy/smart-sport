import { Button } from "@heroui/react";
import type { ClassCalendarQuery } from "@smart-sport/contracts";
import { type ReactNode, useEffect, useState } from "react";
import { ExportDialog } from "../../../../../shared/components/export-dialog/ExportDialog";
import { ImportWizard } from "../../../../../shared/components/import-wizard/ImportWizard";
import { useExportCapabilities } from "../../../../../shared/hooks/export/use-export-capability";
import { useExportDownload } from "../../../../../shared/hooks/export/use-export-download";
import { useImportCapability } from "../../../../../shared/hooks/import/use-import-capability";
import { useImportWizard } from "../../../../../shared/hooks/import/use-import-wizard";
import { initialClassQuery } from "../../class-state";
import { classExportRequest } from "../../hooks/class-requests";
import { useClasses } from "../../hooks/use-classes";
import { ClassList, type ClassTarget } from "../class-list/ClassList";
import { ClassRecord } from "../class-record/ClassRecord";
import { CreateClassDialog } from "../create-class-dialog/CreateClassDialog";

function ClassImportWizard({
  schoolId,
  calendar,
  onExit,
  onChanged,
}: {
  schoolId: string;
  calendar: ClassCalendarQuery;
  onExit: () => void;
  onChanged: () => void;
}) {
  const wizard = useImportWizard({
    feature: "class",
    schoolId,
    calendar,
    onExit,
    onChanged,
  });
  return <ImportWizard {...wizard} />;
}

export function ClassWorkspace({
  identityId,
  schoolId,
  period,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  period: ClassCalendarQuery;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialClassQuery);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [target, setTarget] = useState<ClassTarget | null>(null);
  const scope = { identityId, schoolId, period };
  const data = useClasses(scope, query);
  const canImport = useImportCapability(identityId, schoolId, "class");
  const exportCaps = useExportCapabilities(identityId, schoolId, "class");
  const exporter = useExportDownload({
    schoolId,
    request: () => classExportRequest(scope, query),
  });
  useEffect(() => {
    if (!data.items.isSuccess) return;
    const last = Math.max(1, Math.ceil(data.items.data.total / query.pageSize));
    if (query.page > last) setQuery((current) => ({ ...current, page: last }));
  }, [data.items.isSuccess, data.items.data, query.page, query.pageSize]);
  const page =
    !data.items.isError && data.items.data
      ? data.items.data
      : { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  if (importing) {
    return (
      <section className="classes-page">
        {schoolPicker && (
          <div className="classes-import-picker">{schoolPicker}</div>
        )}
        <ClassImportWizard
          schoolId={schoolId}
          calendar={period}
          onExit={() => setImporting(false)}
          onChanged={() => {
            void data.items.refetch();
            void data.candidates.refetch();
          }}
        />
      </section>
    );
  }
  return (
    <>
      <ClassList
        scopeKey={JSON.stringify(scope)}
        data={page}
        query={query}
        onQueryChange={setQuery}
        headingAccessory={schoolPicker}
        onOpen={setTarget}
        onRestore={(id, version) => {
          void data.restore(id, version, {
            idempotencyKey: crypto.randomUUID(),
            signal: new AbortController().signal,
          });
        }}
        grades={data.candidates.isSuccess ? data.candidates.data.grades : []}
        isUniversity={data.candidates.data?.isUniversity ?? false}
        structure={data.candidates.isSuccess ? data.candidates.data : undefined}
        canCreate={data.candidates.isSuccess && data.candidates.data.canCreate}
        canImport={canImport}
        canExport={exportCaps.canExport}
        onCreate={() => setCreating(true)}
        onImport={() => setImporting(true)}
        onExport={() => exporter.setOpen(true)}
        status={{
          loading: data.items.isPending,
          error: data.items.isError,
          onRetry: () => void data.items.refetch(),
        }}
      />
      <p className="classes-note">当前展示行政班；教学班与任课调整暂未开放。</p>
      <ExportDialog
        open={exporter.open}
        label="行政班"
        canViewSensitive={false}
        includeSensitive={false}
        busy={exporter.busy}
        onIncludeSensitiveChange={() => undefined}
        onOpenChange={exporter.setOpen}
        onConfirm={() => void exporter.requestExport()}
      />
      {data.candidates.isError && (
        <div className="classes-state" role="alert">
          年级候选加载失败，新增暂不可用。
          <Button
            variant="secondary"
            onPress={() => void data.candidates.refetch()}
          >
            重试年级候选
          </Button>
        </div>
      )}
      {creating && (
        <CreateClassDialog
          scope={scope}
          onClose={() => setCreating(false)}
          onSubmit={data.create}
        />
      )}
      {target && (
        <ClassRecord
          key={JSON.stringify(target)}
          scope={scope}
          target={target}
          onClose={() => setTarget(null)}
          onSave={(values, context) => data.save(target.id, values, context)}
          onDelete={(version, context) =>
            data.remove(target.id, version, context)
          }
        />
      )}
    </>
  );
}
