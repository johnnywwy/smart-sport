import { Button, Input, Label, Spinner } from "@heroui/react";
import { createIdempotencyKey } from "@smart-sport/api-client";
import type {
  RopePkControlCommand,
  RopePkRoom,
  RopePkScoringMode,
  RopeSession,
} from "@smart-sport/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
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
  STOP: "■ 紧急叫停",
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
  onBack: _onBack,
}: {
  schoolId: string;
  sessions: RopeSession[];
  onBack?: () => void;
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
  const [pkTab, setPkTab] = useState<"host" | "join">("host");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [copied, setCopied] = useState(false);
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

  useEffect(() => {
    if (!room || (room.status !== "running" && room.status !== "paused")) {
      setElapsedSec(0);
      return;
    }
    const start = room.serverStartAt
      ? Date.parse(room.serverStartAt)
      : Date.now();
    const tick = () =>
      setElapsedSec(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [room?.id, room?.status, room?.serverStartAt, room]);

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

  const formatElapsed = (sec: number) =>
    `00:${String(sec % 60).padStart(2, "0")}`;

  const copyInvite = async () => {
    if (!room?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(room.inviteCode);
      setCopied(true);
      ok(`已复制邀请码 ${room.inviteCode}`);
    } catch {
      ok(`邀请码 ${room.inviteCode}，请手动复制发送给对方老师`);
    }
  };

  const rankedParticipants = room ? pkReportRows(room) : [];
  const maxMetric = rankedParticipants.length
    ? Math.max(
        1,
        ...rankedParticipants.map((participant) =>
          room?.scoringMode === "total_jumps"
            ? participant.totalJumps
            : participant.avgJumps,
        ),
      )
    : 1;
  const isLive =
    room != null && (room.status === "running" || room.status === "paused");
  const isFinished = room?.status === "finished";

  return (
    <div className="rope-pk">
      <div className="rope-pk-tabs" role="tablist" aria-label="PK 建房与应战">
        <Button
          variant="ghost"
          aria-selected={!room && pkTab === "host"}
          aria-pressed={!room && pkTab === "host"}
          className={
            (!room && pkTab === "host") || room
              ? "rope-pk-tab rope-pk-tab--active"
              : "rope-pk-tab"
          }
          onPress={() => setPkTab("host")}
        >
          我发起比赛（建房）
        </Button>
        <Button
          variant="ghost"
          aria-selected={!room && pkTab === "join"}
          aria-pressed={!room && pkTab === "join"}
          className={
            !room && pkTab === "join"
              ? "rope-pk-tab rope-pk-tab--active"
              : "rope-pk-tab"
          }
          onPress={() => setPkTab("join")}
        >
          凭 6 位码应战
        </Button>
      </div>

      {error ? (
        <p className="rope-pk-error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rope-pk-notice" role="status">
          {notice}
        </p>
      ) : null}

      {!room ? (
        pkTab === "host" ? (
          <section className="rope-pk-block" aria-label="选择本班场次建房">
            <h3>选本班场次</h3>
            <p className="rope-pk-hint">
              6 位码跨班/跨校连麦，建房后把邀请码发给对方老师应战。
            </p>
            {sessions.length === 0 ? (
              <p className="rope-pk-hint">
                还没有跳绳场次，先回班级列表新建一场再来连麦。
              </p>
            ) : (
              <div className="rope-pk-session-list">
                {sessions.map((session) => (
                  <Button
                    key={session.id}
                    variant="ghost"
                    aria-pressed={ownSessionId === session.id}
                    className={
                      ownSessionId === session.id
                        ? "rope-pk-session rope-pk-session--active"
                        : "rope-pk-session"
                    }
                    onPress={() => setOwnSessionId(session.id)}
                  >
                    <span>{session.title}</span>
                    <span className="rope-pk-session-state">
                      {ownSessionId === session.id
                        ? "已选为本班场次"
                        : session.status}
                    </span>
                  </Button>
                ))}
              </div>
            )}
            <div className="rope-pk-config-grid">
              <Button
                variant="ghost"
                aria-pressed={scoringMode === "avg_jumps"}
                className={
                  scoringMode === "avg_jumps"
                    ? "rope-pk-config rope-pk-config--active"
                    : "rope-pk-config"
                }
                onPress={() => setScoringMode("avg_jumps")}
              >
                按人均次数定胜负
              </Button>
              <Button
                variant="ghost"
                aria-pressed={scoringMode === "total_jumps"}
                className={
                  scoringMode === "total_jumps"
                    ? "rope-pk-config rope-pk-config--active"
                    : "rope-pk-config"
                }
                onPress={() => setScoringMode("total_jumps")}
              >
                按总次数定胜负
              </Button>
            </div>
            <div className="rope-pk-actions">
              <Button
                variant="primary"
                className="rope-pk-primary"
                isDisabled={busy || !ownSessionId}
                onPress={createRoom}
              >
                {actions.createRoom.isPending ? <Spinner size="sm" /> : null}
                发起连麦
              </Button>
            </div>
          </section>
        ) : (
          <section className="rope-pk-block" aria-label="凭码应战加入">
            <h3>凭 6 位码应战</h3>
            <p className="rope-pk-hint">输入对方 6 位比赛邀请码</p>
            {sessions.length === 0 ? (
              <p className="rope-pk-hint">
                还没有跳绳场次，先回班级列表新建一场再来连麦。
              </p>
            ) : (
              <div className="rope-pk-session-list">
                {sessions.map((session) => (
                  <Button
                    key={session.id}
                    variant="ghost"
                    aria-pressed={ownSessionId === session.id}
                    className={
                      ownSessionId === session.id
                        ? "rope-pk-session rope-pk-session--active"
                        : "rope-pk-session"
                    }
                    onPress={() => setOwnSessionId(session.id)}
                  >
                    <span>{session.title}</span>
                    <span className="rope-pk-session-state">
                      {ownSessionId === session.id
                        ? "已选为本班场次"
                        : session.status}
                    </span>
                  </Button>
                ))}
              </div>
            )}
            <Label htmlFor="rope-pk-invite-input">6 位比赛邀请码</Label>
            <Input
              id="rope-pk-invite-input"
              inputMode="numeric"
              value={inviteInput}
              onChange={(event) => setInviteInput(event.target.value)}
              placeholder="例如 731905"
            />
            <div className="rope-pk-actions">
              <Button
                variant="primary"
                className="rope-pk-primary"
                isDisabled={
                  busy || !ownSessionId || !canEnterInviteCode(inviteInput)
                }
                onPress={joinRoom}
              >
                {actions.joinRoom.isPending ? <Spinner size="sm" /> : null}
                立即应战加入房间
              </Button>
            </div>
          </section>
        )
      ) : (
        <>
          {isHostSchool && room.inviteCode && room.status !== "finished" ? (
            <section className="rope-pk-hero" aria-label="PK 邀请码">
              <div className="rope-pk-hero-top">
                <div>
                  <p>6 位 PK 邀请码 · 最多 8 班同场</p>
                  <strong className="rope-pk-invite tabular-nums">
                    {room.inviteCode}
                  </strong>
                </div>
                <Button
                  variant="ghost"
                  className="rope-pk-copy-btn"
                  onPress={() => void copyInvite()}
                >
                  {copied ? "已复制" : "复制邀请码"}
                </Button>
              </div>
              <p className="rope-pk-hero-note">
                跨校仅广播校名、班名与人均/总次数，保护学生隐私。
                {inviteSecondsLeft != null
                  ? ` 剩余 ${inviteSecondsLeft} 秒过期。`
                  : ""}
              </p>
            </section>
          ) : null}

          <section className="rope-pk-block" aria-label="比赛配置">
            <h3>比赛配置</h3>
            <div className="rope-pk-config-grid">
              <span className="rope-pk-config rope-pk-config--active">
                {room.participants.length <= 2
                  ? "⚡ 2班红蓝 PK"
                  : "🏁 多班火箭赛道"}
              </span>
              <span className="rope-pk-config rope-pk-config--active">
                {room.scoringMode === "total_jumps"
                  ? "按总次数定胜负"
                  : "按人均次数定胜负"}
              </span>
            </div>
            <p className="rope-pk-hint">
              计分口径：{ROPE_PK_SCORING_LABEL[room.scoringMode]}
              {isHostSchool ? "（本校房主）" : "（对方房主）"} · 状态：
              {ROPE_PK_STATUS_LABEL[room.status]}
              {live.connected ? " · 实时已连" : " · 实时未连"}
            </p>
          </section>

          {isLive || isFinished ? (
            <section className="rope-pk-live-hero" aria-label="PK 实时赛况">
              <div className="rope-pk-live-top">
                <div>
                  <p>连麦 PK · {ROPE_PK_STATUS_LABEL[room.status]}</p>
                  <h3>{isLive ? "🔥 全场同步竞速中" : "🏁 比赛已结束"}</h3>
                </div>
                <span className="rope-pk-timer tabular-nums">
                  {formatElapsed(elapsedSec)}
                </span>
              </div>
              {isLive ? (
                <div className="rope-pk-actions">
                  {room.allowedActions.includes("ready") && myParticipant ? (
                    <Button
                      variant="outline"
                      className="rope-pk-live-btn"
                      isDisabled={busy}
                      onPress={toggleReady}
                    >
                      {myParticipant.ready ? "取消准备" : "标记本班已准备"}
                    </Button>
                  ) : null}
                  {(["START", "PAUSE", "RESUME", "STOP"] as const).map(
                    (command) => {
                      if (
                        !room.allowedActions.includes(
                          ACTION_BY_COMMAND[command],
                        )
                      )
                        return null;
                      return (
                        <Button
                          key={command}
                          variant={command === "STOP" ? "danger" : "primary"}
                          className="rope-pk-live-btn"
                          isDisabled={busy}
                          onPress={() => sendControl(command)}
                        >
                          {CONTROL_LABEL[command]}
                        </Button>
                      );
                    },
                  )}
                </div>
              ) : (
                <div className="rope-pk-actions">
                  {room.allowedActions.includes("publish") ? (
                    <Button
                      variant="primary"
                      className="rope-pk-live-btn"
                      isDisabled={busy}
                      onPress={publishRoom}
                    >
                      {actions.publish.isPending ? <Spinner size="sm" /> : null}
                      🏆 触发大屏颁奖台（发布战报锁定）
                    </Button>
                  ) : (
                    <span className="rope-pk-hint">战报已发布锁定。</span>
                  )}
                </div>
              )}
              <p className="rope-pk-live-note">
                仅房主能开始与发布；对战中任一老师都可暂停、恢复或急停，
                急停后立即出战报并锁定名次。遥控教室大屏请用「课堂 →
                大屏遥控」切视图。
              </p>
            </section>
          ) : null}

          <section className="rope-pk-block" aria-label="参赛队伍">
            <div className="rope-pk-block-head">
              <h3>参赛队伍（{room.participants.length}/8）</h3>
              <span className="rope-pk-hint">邀请码发给对方老师即可加入</span>
            </div>
            <div className="rope-pk-teams">
              {room.participants.map((participant) => (
                <div key={participant.id} className="rope-pk-team">
                  <div className="rope-pk-team-main">
                    <strong>
                      {participant.schoolName} · {participant.classDisplayName}
                      {participant.schoolId === room.hostSchoolId
                        ? "（房主）"
                        : ""}
                    </strong>
                    <span>
                      {participant.participantCount} 根跳绳在线 ·{" "}
                      {participant.side === "red" ? "红方" : "蓝方"} · 总{" "}
                      {participant.totalJumps} 次 · 人均 {participant.avgJumps}
                    </span>
                  </div>
                  <span
                    className={
                      participant.ready
                        ? "rope-pk-ready rope-pk-ready--on"
                        : "rope-pk-ready"
                    }
                  >
                    {participant.isWinner
                      ? "胜方"
                      : participant.ready
                        ? "已准备"
                        : "待准备"}
                  </span>
                </div>
              ))}
            </div>
            {!isLive && !isFinished ? (
              <div className="rope-pk-actions">
                {room.allowedActions.includes("ready") && myParticipant ? (
                  <Button
                    variant={myParticipant.ready ? "outline" : "primary"}
                    className="rope-pk-primary"
                    isDisabled={busy}
                    onPress={toggleReady}
                  >
                    {myParticipant.ready ? "取消准备" : "标记本班已准备"}
                  </Button>
                ) : null}
                {(["START", "PAUSE", "RESUME", "STOP"] as const).map(
                  (command) => {
                    if (
                      !room.allowedActions.includes(ACTION_BY_COMMAND[command])
                    )
                      return null;
                    return (
                      <Button
                        key={command}
                        variant={command === "STOP" ? "danger" : "primary"}
                        isDisabled={busy}
                        onPress={() => sendControl(command)}
                      >
                        {CONTROL_LABEL[command]}
                      </Button>
                    );
                  },
                )}
              </div>
            ) : null}
          </section>

          {isLive || isFinished ? (
            <section className="rope-pk-block" aria-label="实时排名">
              <h3>实时排名</h3>
              <div className="rope-pk-ranks">
                {rankedParticipants.map((participant, index) => {
                  const metric =
                    room.scoringMode === "total_jumps"
                      ? participant.totalJumps
                      : participant.avgJumps;
                  const pct = Math.max(
                    8,
                    Math.round((metric / maxMetric) * 100),
                  );
                  const medal =
                    index === 0
                      ? "🥇"
                      : index === 1
                        ? "🥈"
                        : index === 2
                          ? "🥉"
                          : `${index + 1}`;
                  return (
                    <div key={participant.id} className="rope-pk-rank">
                      <div className="rope-pk-rank-top">
                        <span className="rope-pk-rank-name">
                          <span aria-hidden="true">{medal}</span>{" "}
                          {participant.schoolName} ·{" "}
                          {participant.classDisplayName}
                          {participant.isWinner ? " · 胜方" : ""}
                        </span>
                        <span className="rope-pk-rank-metric tabular-nums">
                          {room.scoringMode === "total_jumps"
                            ? `总计 ${participant.totalJumps} 次`
                            : `人均 ${participant.avgJumps} 次`}
                        </span>
                      </div>
                      <div className="rope-pk-rank-track" aria-hidden="true">
                        <span
                          className={
                            participant.side === "red"
                              ? "rope-pk-rank-fill rope-pk-rank-fill--red"
                              : "rope-pk-rank-fill"
                          }
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="rope-pk-block" aria-label="离开房间">
            <div className="rope-pk-actions">
              <Button
                variant="ghost"
                onPress={() => {
                  setRoomOverride(null);
                  setInviteInput("");
                  setPkTab("host");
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
