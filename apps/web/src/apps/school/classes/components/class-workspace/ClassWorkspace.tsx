import type { ClassCalendarQuery } from "@smart-sport/contracts";
import { type ReactNode, useEffect, useState } from "react";
import { initialClassQuery } from "../../class-state";
import { useClasses } from "../../hooks/use-classes";
import { ClassList, type ClassTarget } from "../class-list/ClassList";
import { ClassRecord } from "../class-record/ClassRecord";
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
  const [target, setTarget] = useState<ClassTarget | null>(null);
  const scope = { identityId, schoolId, period };
  const data = useClasses(scope, query);
  useEffect(() => {
    if (!data.items.isSuccess) return;
    const last = Math.max(1, Math.ceil(data.items.data.total / query.pageSize));
    if (query.page > last) setQuery((current) => ({ ...current, page: last }));
  }, [data.items.isSuccess, data.items.data, query.page, query.pageSize]);
  const page =
    !data.items.isError && data.items.data
      ? data.items.data
      : { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  return (
    <>
      <ClassList
        scopeKey={JSON.stringify(scope)}
        data={page}
        query={query}
        onQueryChange={setQuery}
        headingAccessory={schoolPicker}
        onOpen={setTarget}
        status={{
          loading: data.items.isPending,
          error: data.items.isError,
          onRetry: () => void data.items.refetch(),
        }}
      />
      <p className="classes-note">
        当前展示行政班。新增班级、年级筛选、教学班、任课调整及导入导出将在相应接口接入后开放。
      </p>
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
