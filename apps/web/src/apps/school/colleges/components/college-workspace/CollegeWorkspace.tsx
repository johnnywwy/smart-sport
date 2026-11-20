import { useEffect, useState } from "react";
import { initialSchoolQuery } from "../../../../../shared/hooks/school-navigation";
import type { CollegeTarget } from "../../college-state";
import type { CollegeScope } from "../../hooks/college-requests";
import { useColleges } from "../../hooks/use-colleges";
import { CollegeList } from "../college-list/CollegeList";
import { MajorWorkspace } from "../major-workspace/MajorWorkspace";
import { ResourceEditor } from "../resource-editor/ResourceEditor";
import { ResourceState } from "../resource-state/ResourceState";
import "./CollegeWorkspace.css";
export function CollegeWorkspace({ scope }: { scope: CollegeScope }) {
  const [query, setQuery] = useState(initialSchoolQuery),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [target, setTarget] = useState<CollegeTarget | null>(null);
  const data = useColleges(scope, query);
  useEffect(() => {
    if (!data.items.isSuccess) return;
    const last = Math.max(1, Math.ceil(data.items.data.total / query.pageSize));
    if (query.page > last) setQuery((q) => ({ ...q, page: last }));
    else if (!selectedId && data.items.data.items[0])
      setSelectedId(data.items.data.items[0].id);
  }, [
    data.items.isSuccess,
    data.items.data,
    query.pageSize,
    query.page,
    selectedId,
  ]);
  const page =
    !data.items.isError && data.items.data
      ? data.items.data
      : { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  return (
    <>
      <div className="college-workspace">
        <CollegeList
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
