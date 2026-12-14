import { Button, Input, Spinner } from "@heroui/react";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import {
  useClaimPersonalRope,
  usePersonalRopes,
  useUnbindPersonalRope,
} from "../../../../shared/hooks/mobile/use-personal-rope";
import {
  useStudentRopeRecords,
  useStudentRopeSessions,
} from "../../../../shared/hooks/mobile/use-rope-student";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { RopeSimulator } from "./RopeSimulator";
import "./RopeSessions.css";

const SESSION_STATUS_LABELS: Record<string, string> = {
  draft: "待开赛",
  ready: "准备就绪",
  running: "进行中",
  paused: "已暂停",
  finished: "已结束",
  locked: "已锁定",
};

/**
 * 学生跳绳场次与历史（T-234）：列表只含本人班级场次；
 * 顶部支持学生/家长自绑个人自购跳绳；下方历史只看本人记录。
 */
export function RopeSessions() {
  const sessions = useStudentRopeSessions();
  const records = useStudentRopeRecords(1);
  const personalRopes = usePersonalRopes();
  const claimMutation = useClaimPersonalRope();
  const unbindMutation = useUnbindPersonalRope();
  const [openId, setOpenId] = useState<string | null>(null);
  const [ropeCode, setRopeCode] = useState("");
  const [bindFeedback, setBindFeedback] = useState<string | null>(null);

  const handleBind = async () => {
    const code = ropeCode.trim();
    if (code.length < 2) {
      setBindFeedback("请输入或扫描跳绳编号");
      return;
    }
    setBindFeedback(null);
    try {
      await claimMutation.mutateAsync({ code });
      setRopeCode("");
      setBindFeedback("个人跳绳绑定成功！");
    } catch (e) {
      setBindFeedback(e instanceof Error ? e.message : "绑定失败，请重试");
    }
  };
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
  const myRopes = personalRopes.data?.items ?? [];
  return (
    <section aria-label="跳绳场次">
      <div className="rope-personal-card">
        <h3 className="rope-personal-title">我的自购跳绳</h3>
        {myRopes.length > 0 && (
          <CellGroup>
            {myRopes.map((rope) => (
              <div key={rope.id} className="rope-personal-row">
                <Cell
                  title={rope.deviceSn}
                  value={
                    rope.battery != null ? `电量 ${rope.battery}%` : "已绑定"
                  }
                  description={
                    rope.ownerStudentName
                      ? `绑定给：${rope.ownerStudentName}`
                      : "个人专属跳绳"
                  }
                />
                {rope.allowedActions.includes("unbind") && (
                  <div className="rope-sessions-actions">
                    <Button
                      size="sm"
                      variant="ghost"
                      isDisabled={unbindMutation.isPending}
                      onPress={() =>
                        void unbindMutation.mutateAsync({
                          deviceId: rope.id,
                          version: rope.version,
                        })
                      }
                    >
                      解绑
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CellGroup>
        )}
        <div className="rope-personal-bind-row">
          <Input
            aria-label="自购跳绳编号"
            placeholder="输入或扫描绳柄编号绑定"
            value={ropeCode}
            onChange={(e) => setRopeCode(e.target.value)}
          />
          <Button
            size="sm"
            variant="primary"
            isDisabled={claimMutation.isPending}
            onPress={() => void handleBind()}
          >
            绑定跳绳
          </Button>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onPress={() =>
            useApiEvents
              .getState()
              .notifySuccess(
                "「蓝牙自动扫描配对」正在开发中，敬请期待",
                "敬请期待",
              )
          }
        >
          扫描附近蓝牙跳绳（敬请期待）
        </Button>
        {bindFeedback && (
          <p role="status" className="rope-personal-feedback">
            {bindFeedback}
          </p>
        )}
      </div>

      <h3 className="rope-sessions-title">班级跳绳场次</h3>
      {items.length === 0 ? (
        <p className="rope-sessions-empty">当前没有跳绳场次。</p>
      ) : (
        <CellGroup>
          {items.map((item) => (
            <div key={item.id}>
              <Cell
                title={item.title}
                value={SESSION_STATUS_LABELS[item.status] ?? item.status}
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
