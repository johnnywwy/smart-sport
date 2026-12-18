import { Button, Spinner } from "@heroui/react";
import type { RopeSession } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import {
  RopeSessionDetail,
  RopeSessionForm,
} from "../components/rope-session-detail/RopeSessionDetail";
import { RopeSessionList } from "../components/rope-session-list/RopeSessionList";
import {
  initialRopeQuery,
  type RopeScope,
  ropeClassOptions,
  ropeSessionAttendanceOptions,
} from "../hooks/rope-requests";
import { useRopeMutations } from "../hooks/use-rope-mutations";
import {
  useRopeSession,
  useRopeSessionRecords,
  useRopeSessions,
} from "../hooks/use-ropes";
import type { RopeSessionTarget } from "../rope-state";
import "./RopeSessionsPage.css";

/**
 * Web 后台跳绳场次页（T-236）：场次历史列表、详情与一键转存草稿入口。
 * H5 遥控台负责课堂现场控场，后台页做历史回看与设备侧转存，不重复建控场面。
 */
export function RopeSessionsPage({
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
      <section className="rope-sessions-page">
        <header className="rope-sessions-header">
          <h1>跳绳场次</h1>
          {schoolPicker}
        </header>
        <div
          className="rope-sessions-state"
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
    <RopeSessionsWorkspace
      key={JSON.stringify([identityId, schoolId, academic.queryPeriod])}
      scope={{ identityId, schoolId, period: academic.queryPeriod }}
      schoolPicker={schoolPicker}
    />
  );
}

function RopeSessionsWorkspace({
  scope,
  schoolPicker,
}: {
  scope: RopeScope;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialRopeQuery);
  const [target, setTarget] = useState<RopeSessionTarget | null>(null);
  const list = useRopeSessions(scope, query);
  const mutations = useRopeMutations(scope);
  const detailId =
    target &&
    (target.mode === "detail" ||
      target.mode === "sync" ||
      target.mode === "update")
      ? target.id
      : null;
  const detail = useRopeSession(scope, detailId);
  const records = useRopeSessionRecords(scope, detailId);
  const attendance = useQuery(
    ropeSessionAttendanceOptions(
      scope,
      detailId ?? "",
      Boolean(detailId && target?.mode === "detail"),
    ),
  );
  const classOptionsQuery = useQuery(ropeClassOptions(scope));
  const classOptions = classOptionsQuery.data ?? [];
  const items = list.data?.items ?? [];
  const row =
    detailId != null
      ? detail.data?.id === detailId
        ? detail.data
        : items.find((s) => s.id === detailId)
      : undefined;
  const scopeKey = JSON.stringify([scope, target]);
  const reload = async (): Promise<RopeSession> => {
    const result = await detail.refetch();
    if (!result.data) throw new Error("场次加载失败");
    return result.data;
  };

  return (
    <section className="rope-sessions-page">
      <RopeSessionList
        scopeKey={JSON.stringify(scope)}
        headingAccessory={schoolPicker}
        data={
          list.data ?? {
            items: [],
            total: 0,
            page: query.page,
            pageSize: query.pageSize,
          }
        }
        query={query}
        onQueryChange={setQuery}
        status={{
          loading: list.isPending,
          error: list.isError,
          onRetry: () => void list.refetch(),
        }}
        onOpen={setTarget}
      />
      {target?.mode === "detail" || target?.mode === "sync" ? (
        <RopeSessionDetail
          scopeKey={scopeKey}
          target={target}
          {...(row ? { row } : {})}
          records={records.data?.items ?? []}
          attendances={attendance.data?.items ?? []}
          loading={detail.isPending}
          error={detail.isError}
          classOptions={classOptions}
          onClose={() => setTarget(null)}
          onRetry={() => {
            void detail.refetch();
            void records.refetch();
            void attendance.refetch();
          }}
          mutations={mutations}
        />
      ) : target?.mode === "create" || target?.mode === "update" ? (
        <RopeSessionForm
          scopeKey={scopeKey}
          target={target}
          {...(row ? { row } : {})}
          period={scope.period}
          classOptions={classOptions}
          onClose={() => setTarget(null)}
          mutations={mutations}
          onReload={reload}
        />
      ) : null}
    </section>
  );
}
