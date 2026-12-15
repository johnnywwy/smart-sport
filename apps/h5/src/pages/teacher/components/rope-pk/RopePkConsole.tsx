import { Button, Input, Spinner } from "@heroui/react";
import { createIdempotencyKey } from "@smart-sport/api-client";
import type {
  RopePkControlCommand,
  RopePkRoom,
  RopePkScoringMode,
  RopeSession,
} from "@smart-sport/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTeacherRopeActions } from "../../../../shared/hooks/mobile/use-teacher-rope";
import {
  useRopePkLiveRoom,
  useRopePkRoom,
  useTeacherRopePkActions,
} from "../../../../shared/hooks/mobile/use-teacher-rope-pk";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { useSession } from "../../../../shared/stores/session";
import "./RopePkConsole.css";
import { canEnterInviteCode, pkReportRows } from "./rope-pk-logic";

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
 * 发起比赛 / 连麦 PK（1:1 还原设计稿方案 B pkRoom + pkLive，接真实 T-239 接口）：
 * - 进入页面即自动加载本班已关联 pkRoomId 的比赛房间；若有可用场次但尚未建房，自动调用真实建房接口生成 6 位邀请码；
 * - 「我发起比赛（建房）」严格三段式：
 *   1. 纯翠绿邀请码卡（6 位邀请码 + 白色「复制邀请码」胶囊 + 跨校隐私说明）；
 *   2. 白色「比赛配置」卡（比赛名称输入框 + 2班红蓝 PK / 多班火箭赛道 + 按人均次数定胜负 / 按总次数定胜负）；
 *   3. 白色「参赛队伍（N/8）」卡（队伍列表 + 底部双列「标记本班已准备 | ⚡ 同步开赛」）；
 * - 开赛后无缝进入实时竞速视图（🔥 全场同步竞速中 / 🏁 比赛已结束 + 实时排名彩条）。
 */
export function RopePkConsole({
  schoolId,
  sessions,
  onBack: _onBack,
  onCreateSession,
  onOpenScreen,
}: {
  schoolId: string;
  sessions: RopeSession[];
  onBack?: (() => void) | undefined;
  onCreateSession?: (() => void) | undefined;
  onOpenScreen?: (() => void) | undefined;
}) {
  const identityId = useSession((s) => s.currentIdentity?.id);
  const actions = useTeacherRopePkActions();
  const ropeActions = useTeacherRopeActions();

  const initialSession =
    sessions.find((s) => s.pkRoomId != null) ?? sessions[0] ?? null;

  const [ownSessionId, setOwnSessionId] = useState(
    () => initialSession?.id ?? "",
  );
  const [matchTitle, setMatchTitle] = useState(
    () => initialSession?.title ?? "跨校春季跳绳对抗赛",
  );
  const [pkFormat, setPkFormat] = useState<"pk2" | "race">("pk2");
  const [scoringMode, setScoringMode] =
    useState<RopePkScoringMode>("avg_jumps");
  const [inviteInput, setInviteInput] = useState("");
  const [roomOverride, setRoomOverride] = useState<RopePkRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pkTab, setPkTab] = useState<"host" | "join">("host");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [copied, setCopied] = useState(false);
  const [hideFinishedLive, setHideFinishedLive] = useState(false);
  const autoCreateTriedRef = useRef(false);
  const idemRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const preferred =
      sessions.find((s) => s.pkRoomId != null) ?? sessions[0] ?? null;
    if (!ownSessionId && preferred) {
      setOwnSessionId(preferred.id);
      setMatchTitle(preferred.title);
    }
  }, [ownSessionId, sessions]);

  const selectedSession =
    sessions.find((s) => s.id === ownSessionId) ?? initialSession;
  const knownRoomId = roomOverride?.id ?? selectedSession?.pkRoomId ?? null;

  const roomQuery = useRopePkRoom(
    knownRoomId,
    schoolId || null,
    Boolean(knownRoomId && schoolId),
  );
  const live = useRopePkLiveRoom(knownRoomId, schoolId || null);
  const room = live.room ?? roomOverride ?? roomQuery.data ?? null;

  useEffect(() => {
    if (room) {
      setScoringMode(room.scoringMode);
      if (room.participants.length > 2) setPkFormat("race");
    }
  }, [room]);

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

  const notify = (msg: string, title = "操作成功") =>
    useApiEvents.getState().notifySuccess(msg, title);

  const fail = (caught: unknown, fallback: string) => {
    setError(caught instanceof Error ? caught.message : fallback);
  };

  // 有可用场次但尚无关联房间时，进入建房页自动建好房间拿到真实 6 位邀请码
  useEffect(() => {
    if (
      autoCreateTriedRef.current ||
      knownRoomId ||
      !ownSessionId ||
      !schoolId ||
      !identityId
    ) {
      return;
    }
    autoCreateTriedRef.current = true;
    actions.createRoom.mutate(
      {
        body: { schoolId, sessionId: ownSessionId, scoringMode },
        idempotencyKey: createIdempotencyKey(),
      },
      {
        onSuccess: (created) => {
          setRoomOverride(created);
        },
      },
    );
  }, [
    actions.createRoom,
    identityId,
    knownRoomId,
    ownSessionId,
    schoolId,
    scoringMode,
  ]);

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
  }, [room]);

  const createRoom = () => {
    setError(null);
    if (!ownSessionId) {
      fail(new Error("请先新建一场本班跳绳场次，再发起连麦。"), "发起失败");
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
          notify(`已生成 6 位比赛邀请码 ${created.inviteCode ?? ""}`);
        },
        onError: (caught) => fail(caught, "建房失败，请重试。"),
      },
    );
  };

  const saveMatchTitle = () => {
    const trimmed = matchTitle.trim();
    if (!selectedSession || !trimmed || trimmed === selectedSession.title) {
      return;
    }
    ropeActions.updateSession.mutate({
      sessionId: selectedSession.id,
      body: {
        academicYearId: selectedSession.academicYearId,
        semesterId: selectedSession.semesterId,
        sessionType: selectedSession.sessionType,
        title: trimmed,
        mode: selectedSession.mode,
        targetValue: selectedSession.targetValue ?? undefined,
        classIds: selectedSession.classIds,
        version: selectedSession.version,
      },
      idempotencyKey: createIdempotencyKey(),
    });
  };

  const joinRoom = () => {
    setError(null);
    const code = inviteInput.trim();
    if (!canEnterInviteCode(code)) {
      fail(new Error("请输入 6 位数字邀请码"), "加入失败");
      return;
    }
    if (!ownSessionId) {
      fail(new Error("请先新建一场本班跳绳场次再应战"), "加入失败");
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
          setPkTab("host");
          notify(`已凭码 ${code} 加入比赛房间！`);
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
    setError(null);
    const slot = `ready:${room.id}`;
    const nextReady = !myParticipant.ready;
    actions.setReady.mutate(
      {
        roomId: room.id,
        body: {
          schoolId,
          sessionId: myParticipant.sessionId,
          ready: nextReady,
          version: room.version,
        },
        idempotencyKey: keyFor(slot),
      },
      {
        onSuccess: (updated) => {
          rotateKey(slot);
          setRoomOverride(updated);
          notify(nextReady ? "本班已标记为准备就绪" : "已取消准备状态");
        },
        onError: (caught) => fail(caught, "切换准备状态失败，请重试。"),
      },
    );
  };

  const sendControl = (command: RopePkControlCommand) => {
    if (!room) return;
    setError(null);
    if (command === "START") {
      if (myParticipant && !myParticipant.ready) {
        notify("请先点击左侧「标记本班已准备」", "提示");
        return;
      }
      if (room.participants.length < 2) {
        notify("请至少邀请 1 支兄弟班加入房间后再同步开赛", "提示");
        return;
      }
    }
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
          setHideFinishedLive(false);
          setRoomOverride(result.room);
          notify(
            command === "STOP"
              ? "已急停并锁定本场 PK 结果"
              : command === "START"
                ? "全场已同步开赛！"
                : "指令已下发",
          );
        },
        onError: (caught) => fail(caught, "发令失败，请重试。"),
      },
    );
  };

  const publishAndOpenScreen = () => {
    if (!room) {
      onOpenScreen?.();
      return;
    }
    if (!room.allowedActions.includes("publish")) {
      onOpenScreen?.();
      return;
    }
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
          notify("战报已发布，正在前往大屏遥控器触发颁奖台");
          onOpenScreen?.();
        },
        onError: () => onOpenScreen?.(),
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
    } catch {
      // 剪贴板受限时依然通过 Toast 展示邀请码
    }
    setCopied(true);
    notify(`已复制邀请码 ${room.inviteCode}`);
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
  const isFinished = room?.status === "finished" && !hideFinishedLive;

  if (pkTab === "host" && room && (isLive || isFinished)) {
    return (
      <div className="rope-pk">
        <section className="rope-pk-live-hero" aria-label="比赛实时控场">
          <div className="rope-pk-live-top">
            <div>
              <p>{matchTitle}</p>
              <h3>{isLive ? "🔥 全场同步竞速中" : "🏁 比赛已结束"}</h3>
            </div>
            <span className="rope-pk-timer tabular-nums">
              {formatElapsed(elapsedSec)}
            </span>
          </div>
          <div className="rope-pk-live-grid">
            {isLive ? (
              <>
                <Button
                  variant="ghost"
                  className="rope-pk-stop-btn"
                  isDisabled={
                    busy ||
                    !room.allowedActions.includes(ACTION_BY_COMMAND.STOP)
                  }
                  onPress={() => sendControl("STOP")}
                >
                  ■ 紧急叫停
                </Button>
                <Button
                  variant="ghost"
                  className="rope-pk-screen-btn"
                  onPress={() => onOpenScreen?.()}
                >
                  遥控教室大屏
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="ghost"
                  className="rope-pk-podium-btn"
                  isDisabled={busy}
                  onPress={publishAndOpenScreen}
                >
                  🏆 触发大屏颁奖台
                </Button>
                <Button
                  variant="ghost"
                  className="rope-pk-screen-btn"
                  onPress={() => setHideFinishedLive(true)}
                >
                  返回比赛房间
                </Button>
              </>
            )}
          </div>
        </section>

        <section className="rope-pk-block" aria-label="实时排名">
          <h3>实时排名</h3>
          <div className="rope-pk-ranks">
            {rankedParticipants.map((participant, index) => {
              const metric =
                room.scoringMode === "total_jumps"
                  ? participant.totalJumps
                  : participant.avgJumps;
              const pct = Math.max(8, Math.round((metric / maxMetric) * 100));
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
                      {participant.schoolName} · {participant.classDisplayName}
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
                        index === 1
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
      </div>
    );
  }

  return (
    <div className="rope-pk">
      <div className="rope-pk-tabs" role="tablist" aria-label="PK 建房与应战">
        <Button
          variant="ghost"
          aria-selected={pkTab === "host"}
          aria-pressed={pkTab === "host"}
          className={
            pkTab === "host" ? "rope-pk-tab rope-pk-tab--active" : "rope-pk-tab"
          }
          onPress={() => setPkTab("host")}
        >
          我发起比赛（建房）
        </Button>
        <Button
          variant="ghost"
          aria-selected={pkTab === "join"}
          aria-pressed={pkTab === "join"}
          className={
            pkTab === "join" ? "rope-pk-tab rope-pk-tab--active" : "rope-pk-tab"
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

      {pkTab === "join" ? (
        <section className="rope-pk-block" aria-label="凭码应战加入">
          <h3>输入对方 6 位比赛邀请码</h3>
          <Input
            aria-label="6 位比赛邀请码"
            inputMode="numeric"
            maxLength={6}
            className="rope-pk-join-input"
            value={inviteInput}
            onChange={(event) => setInviteInput(event.target.value)}
            placeholder="例如 731905"
          />
          {sessions.length === 0 && onCreateSession ? (
            <Button
              variant="ghost"
              className="rope-pk-inline-link"
              onPress={onCreateSession}
            >
              还没有本班跳绳场次？先新建一场 →
            </Button>
          ) : null}
          <Button
            variant="ghost"
            className="rope-pk-join-submit"
            isDisabled={busy || !canEnterInviteCode(inviteInput)}
            onPress={joinRoom}
          >
            {actions.joinRoom.isPending ? <Spinner size="sm" /> : null}
            立即应战加入房间
          </Button>
        </section>
      ) : (
        <>
          <section className="rope-pk-hero" aria-label="PK 邀请码">
            <div className="rope-pk-hero-top">
              <div>
                <p>6 位 PK 邀请码 · 最多 8 班同场</p>
                <strong className="rope-pk-invite tabular-nums">
                  {room?.inviteCode ??
                    (roomQuery.isLoading || actions.createRoom.isPending
                      ? "生成中…"
                      : "------")}
                </strong>
              </div>
              {room?.inviteCode ? (
                <Button
                  variant="ghost"
                  className="rope-pk-copy-btn"
                  onPress={() => void copyInvite()}
                >
                  {copied ? "已复制" : "复制邀请码"}
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  className="rope-pk-copy-btn"
                  isDisabled={busy || !ownSessionId}
                  onPress={createRoom}
                >
                  发起连麦
                </Button>
              )}
            </div>
            <p className="rope-pk-hero-note">
              跨校仅广播校名、班名与人均/总次数，保护学生隐私。
            </p>
          </section>

          <section className="rope-pk-block" aria-label="比赛配置">
            <h3>比赛配置</h3>
            {sessions.length === 0 ? (
              <div className="rope-pk-empty-box">
                <p className="rope-pk-hint">
                  当前还没有跳绳场次，先新建一场再发起连麦 PK。
                </p>
                {onCreateSession ? (
                  <Button
                    variant="ghost"
                    className="rope-pk-create-btn"
                    onPress={onCreateSession}
                  >
                    + 立即新建跳绳场次
                  </Button>
                ) : null}
              </div>
            ) : (
              <Input
                aria-label="比赛名称"
                className="rope-pk-title-input"
                value={matchTitle}
                onChange={(e) => setMatchTitle(e.target.value)}
                onBlur={saveMatchTitle}
              />
            )}
            <div className="rope-pk-config-grid">
              <Button
                variant="ghost"
                aria-pressed={pkFormat === "pk2"}
                className={
                  pkFormat === "pk2"
                    ? "rope-pk-config rope-pk-config--active"
                    : "rope-pk-config"
                }
                onPress={() => setPkFormat("pk2")}
              >
                ⚡ 2班红蓝 PK
              </Button>
              <Button
                variant="ghost"
                aria-pressed={pkFormat === "race"}
                className={
                  pkFormat === "race"
                    ? "rope-pk-config rope-pk-config--active"
                    : "rope-pk-config"
                }
                onPress={() => setPkFormat("race")}
              >
                🏁 多班火箭赛道
              </Button>
            </div>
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
          </section>

          <section className="rope-pk-block" aria-label="参赛队伍">
            <div className="rope-pk-block-head">
              <h3>参赛队伍（{room ? room.participants.length : 0}/8）</h3>
              {room?.inviteCode ? (
                <Button
                  variant="ghost"
                  className="rope-pk-invite-link"
                  onPress={() => void copyInvite()}
                >
                  + 邀请兄弟班加入
                </Button>
              ) : null}
            </div>
            <div className="rope-pk-teams">
              {room ? (
                room.participants.map((participant) => (
                  <div key={participant.id} className="rope-pk-team">
                    <div className="rope-pk-team-main">
                      <strong>
                        {participant.schoolName} ·{" "}
                        {participant.classDisplayName}
                        {participant.schoolId === room.hostSchoolId
                          ? "（房主）"
                          : ""}
                      </strong>
                      <span>{participant.participantCount} 根跳绳在线</span>
                    </div>
                    <span
                      className={
                        participant.ready
                          ? "rope-pk-ready rope-pk-ready--on"
                          : "rope-pk-ready"
                      }
                    >
                      {participant.ready ? "已准备" : "待准备"}
                    </span>
                  </div>
                ))
              ) : (
                <div className="rope-pk-team">
                  <div className="rope-pk-team-main">
                    <strong>
                      {selectedSession?.title ?? "等待选择本班场次"}（房主）
                    </strong>
                    <span>
                      {ownSessionId
                        ? "点击下方发起连麦生成 6 位邀请码"
                        : "先新建一场本班跳绳场次"}
                    </span>
                  </div>
                  <span className="rope-pk-ready">待准备</span>
                </div>
              )}
            </div>

            {room ? (
              <div className="rope-pk-bottom-grid">
                <Button
                  variant="ghost"
                  className="rope-pk-ready-btn"
                  isDisabled={busy || !myParticipant}
                  onPress={toggleReady}
                >
                  {myParticipant?.ready ? "取消准备" : "标记本班已准备"}
                </Button>
                <Button
                  variant="ghost"
                  className="rope-pk-start-btn"
                  isDisabled={busy}
                  onPress={() => sendControl("START")}
                >
                  ⚡ 同步开赛
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                className="rope-pk-join-submit"
                isDisabled={busy || !ownSessionId}
                onPress={createRoom}
              >
                ⚡ 发起连麦
              </Button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
