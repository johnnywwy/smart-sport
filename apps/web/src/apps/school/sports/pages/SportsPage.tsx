import { Button, Spinner } from "@heroui/react";
import type { ReactNode } from "react";
import { useState } from "react";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { SportTaskDetailDialog } from "../components/sport-task-detail/SportTaskDetailDialog";
import { SportTaskForm } from "../components/sport-task-form/SportTaskForm";
import { SportTaskList } from "../components/sport-task-list/SportTaskList";
import { initialSportQuery, type SportScope } from "../hooks/sport-requests";
import { useSportMutations } from "../hooks/use-sport-mutations";
import { useSports, useSportTask } from "../hooks/use-sports";
import type { SportTaskTarget } from "../sport-state";
import "./SportsPage.css";

/**
 * 后台运动任务页（T-224）：只显示本人布置的任务（接口 listMine 口径），
 * 布置班级仅本人任教班级；无任教关系时列表为空，不伪造示例数据。
 */
export function SportsPage({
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
      <section className="sports-page">
        <header className="sports-page-header">
          <h1>运动任务</h1>
          {schoolPicker}
        </header>
        <div
          className="sports-page-state"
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
    <SportsWorkspace
      key={JSON.stringify([identityId, schoolId, academic.queryPeriod])}
      scope={{ identityId, schoolId, period: academic.queryPeriod }}
      schoolPicker={schoolPicker}
    />
  );
}

function SportsWorkspace({
  scope,
  schoolPicker,
}: {
  scope: SportScope;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialSportQuery);
  const [target, setTarget] = useState<SportTaskTarget | null>(null);
  const data = useSports(scope, query);
  const mutations = useSportMutations(scope);
  const detailId =
    target &&
    (target.mode === "detail" ||
      target.mode === "update" ||
      target.mode === "delete")
      ? target.id
      : null;
  const detail = useSportTask(scope, detailId);
  const page = data.list.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };
  const row =
    target && target.mode !== "create"
      ? (page.items.find((item) => item.id === target.id) ??
        (detail.data && detail.data.id === target.id
          ? {
              ...detail.data,
              allowedActions: ["update" as const, "delete" as const],
            }
          : undefined))
      : undefined;
  const scopeKey = JSON.stringify([scope, target]);

  return (
    <section className="sports-page">
      <header className="sports-page-header">
        <h1>运动任务</h1>
        <p>查看本人布置的运动任务、各班完成进度与学生打卡明细。</p>
        {schoolPicker}
      </header>
      <SportTaskList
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
        onOpen={setTarget}
      />
      {target?.mode === "detail" ? (
        <SportTaskDetailDialog
          title={`进度 · ${detail.data?.sportItemName ?? "运动任务"}`}
          {...(detail.data ? { detail: detail.data } : {})}
          loading={detail.isPending}
          error={detail.isError}
          onClose={() => setTarget(null)}
          onRetry={() => void detail.refetch()}
        />
      ) : target ? (
        target.mode === "create" ? (
          <SportTaskForm
            scopeKey={scopeKey}
            target={target}
            items={data.items.data ?? []}
            classOptions={data.classOptions.data ?? []}
            disabled={
              data.items.isPending ||
              data.classOptions.isPending ||
              data.items.isError ||
              data.classOptions.isError
            }
            onClose={() => setTarget(null)}
            mutations={mutations}
            onReload={async () => {
              const result = await detail.refetch();
              const fresh = result.data;
              if (!fresh) throw new Error("任务加载失败");
              return {
                ...fresh,
                allowedActions: ["update" as const, "delete" as const],
              };
            }}
          />
        ) : (
          <SportTaskForm
            scopeKey={scopeKey}
            target={target}
            items={data.items.data ?? []}
            classOptions={data.classOptions.data ?? []}
            {...(row ? { row } : {})}
            disabled={detail.isPending || detail.isError || !row}
            onClose={() => setTarget(null)}
            mutations={mutations}
            onReload={async () => {
              const result = await detail.refetch();
              const fresh = result.data;
              if (!fresh) throw new Error("任务加载失败");
              return {
                ...fresh,
                allowedActions: ["update" as const, "delete" as const],
              };
            }}
          />
        )
      ) : null}
    </section>
  );
}
