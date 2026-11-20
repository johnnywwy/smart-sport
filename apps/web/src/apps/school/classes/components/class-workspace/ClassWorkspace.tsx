import { Button } from "@heroui/react";
import type { ClassCalendarQuery } from "@smart-sport/contracts";
import { type ReactNode, useEffect, useState } from "react";
import { initialClassQuery } from "../../class-state";
import { useClasses } from "../../hooks/use-classes";
import { ClassList, type ClassTarget } from "../class-list/ClassList";
import { ClassRecord } from "../class-record/ClassRecord";
import { CreateClassDialog } from "../create-class-dialog/CreateClassDialog";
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
        grades={data.candidates.isSuccess ? data.candidates.data.grades : []}
        isUniversity={data.candidates.data?.isUniversity ?? false}
        structure={data.candidates.isSuccess ? data.candidates.data : undefined}
        canCreate={data.candidates.isSuccess && data.candidates.data.canCreate}
        onCreate={() => setCreating(true)}
        status={{
          loading: data.items.isPending,
          error: data.items.isError,
          onRetry: () => void data.items.refetch(),
        }}
      />
      <p className="classes-note">
        当前展示行政班；教学班、任课调整及导入导出暂未开放。
      </p>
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
