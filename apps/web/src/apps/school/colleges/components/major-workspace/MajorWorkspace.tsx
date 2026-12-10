import { useEffect, useState } from "react";
import { ExportDialog } from "../../../../../shared/components/export-dialog/ExportDialog";
import { ImportWizard } from "../../../../../shared/components/import-wizard/ImportWizard";
import { useExportCapabilities } from "../../../../../shared/hooks/export/use-export-capability";
import { useExportDownload } from "../../../../../shared/hooks/export/use-export-download";
import { useImportCapability } from "../../../../../shared/hooks/import/use-import-capability";
import { useImportWizard } from "../../../../../shared/hooks/import/use-import-wizard";
import { initialSchoolQuery } from "../../../../../shared/hooks/school-navigation";
import type { CollegeTarget } from "../../college-state";
import type { CollegeScope } from "../../hooks/college-requests";
import { useCollegeMutations } from "../../hooks/use-college-mutations";
import { useMajors } from "../../hooks/use-majors";
import { MajorList } from "../major-list/MajorList";
import { ResourceEditor } from "../resource-editor/ResourceEditor";
import { ResourceState } from "../resource-state/ResourceState";

function MajorImportWizard({
  schoolId,
  onExit,
  onChanged,
}: {
  schoolId: string;
  onExit: () => void;
  onChanged: () => void;
}) {
  const wizard = useImportWizard({
    feature: "major",
    schoolId,
    onExit,
    onChanged,
  });
  return <ImportWizard {...wizard} />;
}

export function MajorWorkspace({
  scope,
  collegeId,
}: {
  scope: CollegeScope;
  collegeId: string;
}) {
  const [query, setQuery] = useState(initialSchoolQuery),
    [target, setTarget] = useState<CollegeTarget | null>(null),
    [importing, setImporting] = useState(false);
  const data = useMajors(scope, collegeId, query);
  const mutations = useCollegeMutations(scope);
  const canImport = useImportCapability(
    scope.identityId,
    scope.schoolId,
    "major",
  );
  const exportCaps = useExportCapabilities(
    scope.identityId,
    scope.schoolId,
    "major",
  );
  const exporter = useExportDownload({
    schoolId: scope.schoolId,
    request: () => ({
      feature: "major",
      query: {
        page: query.page,
        pageSize: query.pageSize,
        collegeId,
        ...(query.keyword ? { keyword: query.keyword } : {}),
      },
    }),
  });
  useEffect(() => {
    if (!data.items.isSuccess) return;
    const last = Math.max(1, Math.ceil(data.items.data.total / query.pageSize));
    if (query.page > last) setQuery((q) => ({ ...q, page: last }));
  }, [data.items.isSuccess, data.items.data, query.pageSize, query.page]);
  if (data.college.isError || !data.college.data)
    return (
      <ResourceState
        loading={data.college.isPending}
        message={
          data.college.isPending
            ? "正在加载学院…"
            : "所选学院加载失败，可能已删除或当前无权查看。"
        }
        onRetry={() => void data.college.refetch()}
      />
    );
  const college = data.college.data;
  const page =
    !data.items.isError && data.items.data
      ? data.items.data
      : { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  return (
    <>
      <MajorList
        canImport={canImport}
        canExport={exportCaps.canExport}
        onImport={() => setImporting(true)}
        onExport={() => exporter.setOpen(true)}
        scopeKey={JSON.stringify([scope, collegeId])}
        collegeName={college.name}
        data={page}
        query={query}
        onQueryChange={setQuery}
        canCreate={
          data.capabilities.isSuccess && data.capabilities.data.canCreateMajor
        }
        onOpen={setTarget}
        onRestore={(kind, id, version) => {
          void mutations.restore(kind, id, version, {
            idempotencyKey: crypto.randomUUID(),
            signal: new AbortController().signal,
          });
        }}
        status={{
          loading: data.items.isPending,
          error: data.items.isError,
          onRetry: () => void data.items.refetch(),
        }}
      />
      {data.capabilities.isError && (
        <ResourceState
          compact
          message="专业新增权限校验失败。"
          onRetry={() => void data.capabilities.refetch()}
        />
      )}
      {importing && (
        <MajorImportWizard
          schoolId={scope.schoolId}
          onExit={() => setImporting(false)}
          onChanged={() => {
            void data.items.refetch();
            void data.capabilities.refetch();
          }}
        />
      )}
      <ExportDialog
        open={exporter.open}
        label="专业"
        canViewSensitive={false}
        includeSensitive={false}
        busy={exporter.busy}
        onIncludeSensitiveChange={() => undefined}
        onOpenChange={exporter.setOpen}
        onConfirm={() => void exporter.requestExport()}
      />
      {target && (
        <ResourceEditor
          key={JSON.stringify(target)}
          scope={scope}
          target={target}
          college={college}
          onClose={() => {
            setTarget(null);
          }}
          onDeleted={() => {}}
        />
      )}
    </>
  );
}
