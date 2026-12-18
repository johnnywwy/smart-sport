import { useEffect, useState } from "react";
import { ExportDialog } from "../../../../../shared/components/export-dialog/ExportDialog";
import { ImportWizard } from "../../../../../shared/components/import-wizard/ImportWizard";
import { ApiError } from "../../../../../shared/errors/api-error";
import { useExportCapabilities } from "../../../../../shared/hooks/export/use-export-capability";
import { useExportDownload } from "../../../../../shared/hooks/export/use-export-download";
import { useImportCapability } from "../../../../../shared/hooks/import/use-import-capability";
import { useImportWizard } from "../../../../../shared/hooks/import/use-import-wizard";
import { initialSchoolQuery } from "../../../../../shared/hooks/school-navigation";
import type { CollegeTarget } from "../../college-state";
import type { CollegeScope } from "../../hooks/college-requests";
import { useCollegeMutations } from "../../hooks/use-college-mutations";
import { useColleges } from "../../hooks/use-colleges";
import { CollegeList } from "../college-list/CollegeList";
import { MajorWorkspace } from "../major-workspace/MajorWorkspace";
import { ResourceEditor } from "../resource-editor/ResourceEditor";
import { ResourceState } from "../resource-state/ResourceState";
import "./CollegeWorkspace.css";

function CollegeImportWizard({
  schoolId,
  onExit,
  onChanged,
}: {
  schoolId: string;
  onExit: () => void;
  onChanged: () => void;
}) {
  const wizard = useImportWizard({
    feature: "college",
    schoolId,
    onExit,
    onChanged,
  });
  return <ImportWizard {...wizard} />;
}

export function CollegeWorkspace({ scope }: { scope: CollegeScope }) {
  const [query, setQuery] = useState(initialSchoolQuery),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [target, setTarget] = useState<CollegeTarget | null>(null),
    [importing, setImporting] = useState(false);
  const data = useColleges(scope, query);
  const mutations = useCollegeMutations(scope);
  const canImport = useImportCapability(
    scope.identityId,
    scope.schoolId,
    "college",
  );
  const exportCaps = useExportCapabilities(
    scope.identityId,
    scope.schoolId,
    "college",
  );
  const exporter = useExportDownload({
    schoolId: scope.schoolId,
    request: () => ({
      feature: "college",
      query: {
        page: query.page,
        pageSize: query.pageSize,
        ...(query.keyword ? { keyword: query.keyword } : {}),
      },
    }),
  });
  useEffect(() => {
    if (!data.items.isSuccess) return;
    const last = Math.max(1, Math.ceil(data.items.data.total / query.pageSize));
    if (query.page > last) setQuery((q) => ({ ...q, page: last }));
    else if (!selectedId && !query.deleted && data.items.data.items[0])
      setSelectedId(data.items.data.items[0].id);
  }, [
    data.items.isSuccess,
    data.items.data,
    query.pageSize,
    query.page,
    selectedId,
    query.deleted,
  ]);
  const notUniversity =
    data.items.isError &&
    data.items.error instanceof ApiError &&
    (data.items.error.status === 400 || data.items.error.status === 404);
  if (notUniversity) {
    return (
      <ResourceState message="当前学校暂不涉及院系专业（仅大学学段需要维护学院与专业）。如需查看，请在顶部切换至大学院校。" />
    );
  }
  const page =
    !data.items.isError && data.items.data
      ? data.items.data
      : { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  return (
    <>
      <div className="college-workspace">
        <CollegeList
          canImport={canImport}
          canExport={exportCaps.canExport}
          onImport={() => setImporting(true)}
          onExport={() => exporter.setOpen(true)}
          scopeKey={JSON.stringify(scope)}
          data={page}
          query={query}
          onQueryChange={(next) => {
            setSelectedId(null);
            setQuery(next);
          }}
          selectedId={selectedId}
          onSelect={(row) => setSelectedId(row.id)}
          canCreate={
            data.capabilities.isSuccess &&
            data.capabilities.data.canCreateCollege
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
        <div className="college-major-panel">
          {data.items.isError ? (
            <ResourceState
              message="学院列表加载失败，请重试后查看专业。"
              onRetry={() => void data.items.refetch()}
            />
          ) : query.deleted ? (
            <ResourceState message="回收站中查看已删除的学院与专业，在左侧使用恢复操作还原。" />
          ) : selectedId ? (
            <MajorWorkspace
              key={JSON.stringify([scope, selectedId])}
              scope={scope}
              collegeId={selectedId}
            />
          ) : (
            <ResourceState
              loading={data.items.isPending}
              message={
                data.items.isPending
                  ? "正在加载学院…"
                  : "请选择左侧学院，查看和管理该学院的专业。"
              }
            />
          )}
        </div>
      </div>
      {data.capabilities.isError && (
        <ResourceState
          compact
          message="学院新增权限校验失败，院系专业仅适用于已开通的大学。"
          onRetry={() => void data.capabilities.refetch()}
        />
      )}
      {importing && (
        <CollegeImportWizard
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
        label="学院"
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
          onClose={() => {
            setTarget(null);
            if (target.mode !== "delete") void data.refreshDetails();
          }}
          onDeleted={(id) => {
            if (selectedId === id) setSelectedId(null);
          }}
        />
      )}
    </>
  );
}
