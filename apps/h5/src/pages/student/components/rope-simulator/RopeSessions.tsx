import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import {
  useStudentRopeRecords,
  useStudentRopeSessions,
} from "../../../../shared/hooks/mobile/use-rope-student";
import { RopeSimulator } from "./RopeSimulator";
import "./RopeSessions.css";

/**
 * 学生跳绳场次与历史（T-234）：列表只含本人班级场次；
 * running 场次可开手机模拟并收 SSE 发令上报；下方历史只看本人记录。
 */
export function RopeSessions() {
  const sessions = useStudentRopeSessions();
  const records = useStudentRopeRecords(1);
  const [openId, setOpenId] = useState<string | null>(null);
  if (sessions.isLoading)
    return (
      <p role="status" className="rope-sessions-state">
        <Spinner size="sm" /> 正在加载跳绳场次…
      </p>
    );
  if (sessions.isError)
    return (
      <div className="rope-sessions-state" role="alert">
        <span>跳绳场次加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => void sessions.refetch()}
        >
          重试
        </Button>
      </div>
    );
  const items = sessions.data?.items ?? [];
  return (
    <section aria-label="跳绳场次">
      {items.length === 0 ? (
        <p className="rope-sessions-empty">当前没有跳绳场次。</p>
      ) : (
        <CellGroup>
          {items.map((item) => (
            <div key={item.id}>
              <Cell
                title={item.title}
                value={item.status}
                description={
                  item.myRecord
                    ? `已跳 ${item.myRecord.jumps} 次`
                    : "还没有记录"
                }
              />
              <div className="rope-sessions-actions">
                <Button
                  variant="outline"
                  size="sm"
                  onPress={() => setOpenId(openId === item.id ? null : item.id)}
                >
                  {openId === item.id ? "收起模拟" : "手机模拟跳绳"}
                </Button>
              </div>
              {openId === item.id ? (
                <RopeSimulator sessionId={item.id} canReport={item.canReport} />
              ) : null}
            </div>
          ))}
        </CellGroup>
      )}
      <h3 className="rope-sessions-title">我的跳绳历史</h3>
      {records.isLoading ? (
        <p role="status" className="rope-sessions-state">
          <Spinner size="sm" /> 正在加载历史…
        </p>
      ) : records.isError ? (
        <p className="rope-sessions-state" role="alert">
          历史加载失败。
        </p>
      ) : (records.data?.items.length ?? 0) === 0 ? (
        <p className="rope-sessions-empty">还没有跳绳记录。</p>
      ) : (
        <CellGroup>
          {(records.data?.items ?? []).map((item) => (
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
