import { useEffect, useState } from "react";
import { initialSchoolQuery } from "../../../../../shared/hooks/school-navigation";
import type { CollegeTarget } from "../../college-state";
import type { CollegeScope } from "../../hooks/college-requests";
import { useMajors } from "../../hooks/use-majors";
import { MajorList } from "../major-list/MajorList";
import { ResourceEditor } from "../resource-editor/ResourceEditor";
import { ResourceState } from "../resource-state/ResourceState";
export function MajorWorkspace({
  scope,
  collegeId,
}: {
  scope: CollegeScope;
  collegeId: string;
}) {
  const [query, setQuery] = useState(initialSchoolQuery),
    [target, setTarget] = useState<CollegeTarget | null>(null);
  const data = useMajors(scope, collegeId, query);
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
        scopeKey={JSON.stringify([scope, collegeId])}
        collegeName={college.name}
        data={page}
        query={query}
        onQueryChange={setQuery}
        canCreate={
          data.capabilities.isSuccess && data.capabilities.data.canCreateMajor
        }
        onOpen={setTarget}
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
