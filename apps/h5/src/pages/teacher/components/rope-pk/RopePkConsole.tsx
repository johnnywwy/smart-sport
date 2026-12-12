import { Button, Input, Label, Spinner } from "@heroui/react";
import { createIdempotencyKey } from "@smart-sport/api-client";
import type {
  RopePkControlCommand,
  RopePkRoom,
  RopePkScoringMode,
  RopeSession,
} from "@smart-sport/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import {
  useRopePkLiveRoom,
  useTeacherRopePkActions,
} from "../../../../shared/hooks/mobile/use-teacher-rope-pk";
import { useSession } from "../../../../shared/stores/session";
import "./RopePkConsole.css";
import {
  canEnterInviteCode,
  pkInviteSecondsLeft,
  pkReportRows,
  ROPE_PK_SCORING_LABEL,
  ROPE_PK_STATUS_LABEL,
} from "./rope-pk-logic";

const CONTROL_LABEL: Record<RopePkControlCommand, string> = {
  START: "开始对战",
  PAUSE: "暂停",
  RESUME: "恢复",
  STOP: "急停结束",
};

const ACTION_BY_COMMAND: Record<
  RopePkControlCommand,
  RopePkRoom["allowedActions"][number]
> = {
  START: "start",
  PAUSE: "pause",
  RESUME: "resume",
  STOP: "stop",
};

/**
 * 连麦 PK 控场页（T-239，spec 20 §4.5）：老师凭 6 位邀请码 30 秒内完成建房/应战开赛。
 * - 本校可选场次来自教师场次列表（服务端按任教范围裁决），建房计分模式可切人均/总次数；
 * - 房间快照与实时流只含聚合（校名、班级展示名、人数、总/人均次数），不下发学生明细；
 * - 按钮可用性只认服务端 allowedActions：开始/发布仅房主，急停/暂停/恢复任一参赛方可点；
 * - 邀请码仅房主可见且十分钟过期，非房主界面不渲染邀请码。
 */
export function RopePkConsole({
  schoolId,
  sessions,
  onBack,
}: {
  schoolId: string;
  sessions: RopeSession[];
  onBack: () => void;
}) {
  const identityId = useSession((s) => s.currentIdentity?.id);
  const actions = useTeacherRopePkActions();
  const [ownSessionId, setOwnSessionId] = useState("");
  const [scoringMode, setScoringMode] =
    useState<RopePkScoringMode>("avg_jumps");
  const [inviteInput, setInviteInput] = useState("");
  const [roomOverride, setRoomOverride] = useState<RopePkRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const idemRef = useRef<Record<string, string>>({});

  const roomId = roomOverride?.id ?? null;
  const live = useRopePkLiveRoom(roomId, schoolId || null);
  const room = live.room ?? roomOverride;
  const isHostSchool = Boolean(room && room.hostSchoolId === schoolId);
  const inviteSecondsLeft = room ? pkInviteSecondsLeft(room, nowMs) : null;

  useEffect(() => {
    if (!room?.inviteExpiresAt || room.status === "finished") return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [room?.inviteExpiresAt, room?.status]);

  const fail = (caught: unknown, fallback: string) => {
    setError(caught instanceof Error ? caught.message : fallback);
    setNotice(null);
  };
  const ok = (message: string) => {
    setNotice(message);
    setError(null);
  };
  const keyFor = (slot: string) => {
    const existing = idemRef.current[slot];
    if (existing) return existing;
    const created = createIdempotencyKey();
    idemRef.current[slot] = created;
    return created;
  };
  const rotateKey = (slot: string) => {
    idemRef.current[slot] = createIdempotencyKey();
  };

  const createRoom = () => {
    if (!ownSessionId) {
      fail(new Error("先选本班一场跳绳场次，再发起连麦。"), "发起失败");
      return;
    }
    actions.createRoom.mutate(
      {
        body: { schoolId, sessionId: ownSessionId, scoringMode },
        idempotencyKey: keyFor("create"),
      },
      {
        onSuccess: (created) => {
          rotateKey("create");
          setRoomOverride(created);
          ok("PK 房间已建好，把邀请码发给对方老师应战。");
        },
        onError: (caught) => fail(caught, "建房失败，请重试。"),
      },
    );
  };

  const joinRoom = () => {
    const code = inviteInput.trim();
    if (!canEnterInviteCode(code)) {
      fail(new Error("邀请码是 6 位数字，请核对后重试。"), "加入失败");
      return;
    }
    if (!ownSessionId) {
      fail(new Error("先选本班一场跳绳场次，再凭邀请码应战。"), "加入失败");
      return;
    }
    actions.joinRoom.mutate(
      {
        body: { inviteCode: code, schoolId, sessionId: ownSessionId },
        idempotencyKey: keyFor("join"),
      },
      {
        onSuccess: (joined) => {
          rotateKey("join");
          setRoomOverride(joined);
          ok("已加入对方房间，点就绪等房主发令。");
        },
        onError: (caught) =>
          fail(caught, "加入失败，邀请码可能已过期或房间已开赛。"),
      },
    );
  };

  const myParticipant = useMemo(
    () =>
      room?.participants.find(
        (p) => p.schoolId === schoolId && p.sessionId === ownSessionId,
      ) ?? room?.participants.find((p) => p.schoolId === schoolId),
    [room, schoolId, ownSessionId],
  );

  const toggleReady = () => {
    if (!room || !myParticipant || !identityId) return;
    const slot = `ready:${room.id}`;
    actions.setReady.mutate(
      {
        roomId: room.id,
        body: {
          schoolId,
          sessionId: myParticipant.sessionId,
          ready: !myParticipant.ready,
          version: room.version,
        },
        idempotencyKey: keyFor(slot),
      },
      {
        onSuccess: (updated) => {
          rotateKey(slot);
          setRoomOverride(updated);
          ok("就绪状态已更新。");
        },
        onError: (caught) => fail(caught, "切换就绪失败，请重试。"),
      },
    );
  };

  const sendControl = (command: RopePkControlCommand) => {
    if (!room) return;
    const slot = `control:${room.id}:${command}`;
    actions.control.mutate(
      {
        roomId: room.id,
        body: {
          schoolId,
          sessionId: myParticipant?.sessionId,
          command,
          version: room.version,
        },
        idempotencyKey: keyFor(slot),
      },
      {
        onSuccess: (result) => {
          rotateKey(slot);
          setRoomOverride(result.room);
          ok(
            command === "STOP"
              ? "已急停结束，战报已出。"
              : `已下发${CONTROL_LABEL[command]}指令。`,
          );
        },
        onError: (caught) => fail(caught, "发令失败，请重试。"),
      },
    );
  };

  const publishRoom = () => {
    if (!room) return;
    const slot = `publish:${room.id}`;
    actions.publish.mutate(
      {
        roomId: room.id,
        body: { schoolId, version: room.version },
        idempotencyKey: keyFor(slot),
      },
      {
        onSuccess: (result) => {
          rotateKey(slot);
          setRoomOverride(result.room);
          ok("战报已发布锁定。");
        },
        onError: (caught) => fail(caught, "发布失败，请重试。"),
      },
    );
  };

  const busy =
    actions.createRoom.isPending ||
    actions.joinRoom.isPending ||
    actions.setReady.isPending ||
    actions.control.isPending ||
    actions.publish.isPending;

  return (
    <div className="rope-pk">
      <div className="rope-pk-head">
        <h2>连麦 PK 控场</h2>
        <span className="rope-pk-badge">
          {room ? ROPE_PK_STATUS_LABEL[room.status] : "未开房"}
        </span>
        {room ? (
          <span className={live.connected ? "rope-pk-live" : "rope-pk-offline"}>
            {live.connected ? "实时已连" : "实时未连"}
          </span>
        ) : null}
        <Button variant="ghost" onPress={onBack}>
          返回
        </Button>
      </div>
      {error ? <p>{error}</p> : null}
      {notice ? <p>{notice}</p> : null}

      {!room ? (
        <>
          <section className="rope-pk-block">
            <h3>选本班场次</h3>
            {sessions.length === 0 ? (
              <p>还没有跳绳场次，先回班级列表新建一场再来连麦。</p>
            ) : (
              <CellGroup>
                {sessions.map((session) => (
                  <Cell
                    key={session.id}
                    title={session.title}
                    value={
                      ownSessionId === session.id ? "已选" : session.status
                    }
                    description="点选为本班 PK 场次"
                    onPress={() => setOwnSessionId(session.id)}
                  />
                ))}
              </CellGroup>
            )}
            <div className="rope-pk-actions">
              <Button
                onPress={() => setScoringMode("avg_jumps")}
                variant={scoringMode === "avg_jumps" ? "primary" : "ghost"}
              >
                按人均定胜负
              </Button>
              <Button
                onPress={() => setScoringMode("total_jumps")}
                variant={scoringMode === "total_jumps" ? "primary" : "ghost"}
              >
                按总次数定胜负
              </Button>
            </div>
          </section>
          <section className="rope-pk-block">
            <h3>我发起（建房）</h3>
            <p>建房后把 6 位邀请码发给对方老师，对方凭码选本班场次加入。</p>
            <div className="rope-pk-actions">
              <Button isDisabled={busy || !ownSessionId} onPress={createRoom}>
                {actions.createRoom.isPending ? <Spinner /> : null}
                发起连麦
              </Button>
            </div>
          </section>
          <section className="rope-pk-block">
            <h3>对方发起，我应战</h3>
            <Label htmlFor="rope-pk-invite-input">输入 6 位邀请码</Label>
            <Input
              id="rope-pk-invite-input"
              inputMode="numeric"
              value={inviteInput}
              onChange={(event) => setInviteInput(event.target.value)}
              placeholder="例如 731905"
            />
            <div className="rope-pk-actions">
              <Button
                isDisabled={
                  busy || !ownSessionId || !canEnterInviteCode(inviteInput)
                }
                onPress={joinRoom}
              >
                {actions.joinRoom.isPending ? <Spinner /> : null}
                凭邀请码加入
              </Button>
            </div>
          </section>
        </>
      ) : (
        <>
          {isHostSchool && room.inviteCode && room.status !== "finished" ? (
            <section className="rope-pk-block">
              <h3>邀请码（发给对方老师）</h3>
              <p className="rope-pk-invite">{room.inviteCode}</p>
              <p>
                {inviteSecondsLeft != null
                  ? `剩余 ${inviteSecondsLeft} 秒过期`
                  : "十分钟内有效"}
                ，对方打开连麦页选本班场次后凭码加入。
              </p>
            </section>
          ) : null}
          <section className="rope-pk-block">
            <h3>参赛队伍</h3>
            <CellGroup>
              {room.participants.map((participant) => (
                <Cell
                  key={participant.id}
                  title={`${participant.schoolName} · ${participant.classDisplayName}`}
                  value={
                    participant.isWinner
                      ? "胜方"
                      : participant.ready
                        ? "已就绪"
                        : "未就绪"
                  }
                  description={`${
                    participant.side === "red" ? "红方" : "蓝方"
                  } · ${participant.participantCount} 人 · 总 ${
                    participant.totalJumps
                  } 次 · 人均 ${participant.avgJumps}`}
                />
              ))}
            </CellGroup>
            <p>
              计分口径：{ROPE_PK_SCORING_LABEL[room.scoringMode]}
              {isHostSchool ? "（本校房主）" : "（对方房主）"}
            </p>
          </section>
          {room.status !== "finished" ? (
            <section className="rope-pk-block">
              <h3>控场发令</h3>
              <div className="rope-pk-actions">
                {room.allowedActions.includes("ready") && myParticipant ? (
                  <Button isDisabled={busy} onPress={toggleReady}>
                    {myParticipant.ready ? "取消就绪" : "点就绪"}
                  </Button>
                ) : null}
                {(["START", "PAUSE", "RESUME", "STOP"] as const).map(
                  (command) => {
                    const allowed = room.allowedActions.includes(
                      ACTION_BY_COMMAND[command],
                    );
                    if (!allowed) return null;
                    return (
                      <Button
                        key={command}
                        isDisabled={busy}
                        variant={command === "STOP" ? "danger" : "primary"}
                        onPress={() => sendControl(command)}
                      >
                        {CONTROL_LABEL[command]}
                      </Button>
                    );
                  },
                )}
              </div>
              <p>
                仅房主能开始与发布；对战中任一老师都可暂停、恢复或急停，
                急停后立即出战报并锁定名次。
              </p>
            </section>
          ) : (
            <section className="rope-pk-block">
              <h3>赛后战报</h3>
              <CellGroup>
                {pkReportRows(room).map((participant, index) => (
                  <Cell
                    key={participant.id}
                    title={`第 ${index + 1} 名 · ${participant.schoolName}`}
                    value={
                      participant.isWinner ? (
                        <span className="rope-pk-winner">胜方</span>
                      ) : (
                        "—"
                      )
                    }
                    description={`${participant.classDisplayName} · ${
                      participant.side === "red" ? "红方" : "蓝方"
                    } · ${participant.participantCount} 人 · 总 ${
                      participant.totalJumps
                    } 次 · 人均 ${participant.avgJumps}`}
                  />
                ))}
              </CellGroup>
              {room.allowedActions.includes("publish") ? (
                <div className="rope-pk-actions">
                  <Button isDisabled={busy} onPress={publishRoom}>
                    {actions.publish.isPending ? <Spinner /> : null}
                    发布战报锁定
                  </Button>
                </div>
              ) : (
                <p>战报已发布锁定，等待房主发布时以房主界面为准。</p>
              )}
            </section>
          )}
          <section className="rope-pk-block">
            <h3>离开房间</h3>
            <div className="rope-pk-actions">
              <Button
                variant="ghost"
                onPress={() => {
                  setRoomOverride(null);
                  setInviteInput("");
                  ok("已离开房间视图，可重新建房或凭码加入。");
                }}
              >
                离开并选场次
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
