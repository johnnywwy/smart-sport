import { Button, Spinner } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import { ropeGuardianRecordsSchema } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { useSession } from "../../../../shared/stores/session";
import "./ChildRopeRecords.css";

/**
 * 家长只读查看已绑定孩子跳绳记录（T-234）：按 studentIndexId 解析，
 * 只看该孩子记录，无上报入口；未绑定/已解绑由后端 404 拦截。
 */
export function ChildRopeRecords({ child }: { child: GuardianChild }) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const query = useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "rope-guardian-records",
      child.schoolId,
      child.studentIndexId,
    ],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${child.schoolId}/rope/guardian/records?studentIndexId=${child.studentIndexId}&page=1&pageSize=20`,
        ropeGuardianRecordsSchema,
        { signal },
      ),
  });
  if (query.isLoading)
    return (
      <p role="status" className="child-rope-state">
        <Spinner size="sm" /> 正在加载孩子跳绳记录…
      </p>
    );
  if (query.isError)
    return (
      <div className="child-rope-state" role="alert">
        <span>{child.studentName}的跳绳记录加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => void query.refetch()}
        >
          重试
        </Button>
      </div>
    );
  const items = query.data?.items ?? [];
  return (
    <section aria-label={`${child.studentName}跳绳记录`}>
      <h3 className="child-rope-title">{child.studentName}跳绳记录</h3>
      {items.length === 0 ? (
        <p className="child-rope-empty">还没有跳绳记录。</p>
      ) : (
        <CellGroup>
          {items.map((item) => (
            <Cell
              key={item.id}
              title={item.sessionTitle}
              value={`${item.jumps} 次`}
              description={`断绳 ${item.trips} 次 · ${item.durationSec} 秒`}
            />
          ))}
        </CellGroup>
      )}
    </section>
  );
}
