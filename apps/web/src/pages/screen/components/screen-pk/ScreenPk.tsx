import { Button } from "@heroui/react";
import type { RopePkRoom } from "@smart-sport/contracts";
import { useEffect, useRef, useState } from "react";
import {
  pkLayoutKind,
  pkRanked,
  pkScoreOf,
  pkTugPercent,
} from "../../screen-pk-state";
import "./ScreenPk.css";

const LANE_COLORS = [
  "#fbbf24",
  "#38bdf8",
  "#34d399",
  "#e879f9",
  "#fb7185",
  "#a3e635",
  "#f97316",
  "#818cf8",
] as const;

/**
 * 大屏 PK 视图（T-240 高动感升级版）：
 * - 2 席红蓝对决：热血游戏化双阵营卡、流光能量拉锯条、换领跑适度微震与进度条冲击波；
 * - 3–8 席火箭竞速赛道：星空赛道、火箭贴边不穿框、按领跑队伍颜色显示领跑参考线；
 * - 赛后：先定格展示冠军冲破屏幕横幅，由老师手动点击（或手机遥控切 podium）进入领奖台。
 * 只渲染脱敏聚合（校名、班级展示名、人数、总/人均次数），不渲染学生明细。
 */
export function ScreenPk({
  room,
  forcePodium = false,
}: {
  room: RopePkRoom;
  forcePodium?: boolean;
}) {
  const ranked = pkRanked(room);
  const maxScore = Math.max(
    1,
    ...ranked.map((p) => pkScoreOf(p, room.scoringMode)),
  );
  const finished = room.status === "finished";
  const [manualPodium, setManualPodium] = useState(false);
  const [shake, setShake] = useState(false);
  const [waveSide, setWaveSide] = useState<"red" | "blue" | null>(null);
  const prevLeaderRef = useRef<string | null>(null);

  const leaderId = ranked[0]?.id ?? null;
  const leaderSide = ranked[0]?.side ?? null;

  // 仅在领跑方发生变化时触发一次轻微震屏与进度条冲击波，避免高频抖动。
  useEffect(() => {
    if (
      prevLeaderRef.current &&
      leaderId &&
      prevLeaderRef.current !== leaderId
    ) {
      setShake(true);
      if (leaderSide === "red" || leaderSide === "blue") {
        setWaveSide(leaderSide);
      }
      const timer = window.setTimeout(() => {
        setShake(false);
        setWaveSide(null);
      }, 850);
      prevLeaderRef.current = leaderId;
      return () => window.clearTimeout(timer);
    }
    prevLeaderRef.current = leaderId;
    return undefined;
  }, [leaderId, leaderSide]);

  const showPodium = finished && (forcePodium || manualPodium);

  if (showPodium) {
    return (
      <section aria-label="荣耀领奖台" className="screen-pk">
        <ScreenPkPodium
          room={room}
          ranked={ranked}
          onBackToArena={forcePodium ? undefined : () => setManualPodium(false)}
        />
      </section>
    );
  }

  const rootClass = shake ? "screen-pk screen-pk--shake" : "screen-pk";

  if (pkLayoutKind(room) === "duo") {
    const [red, blue] = room.participants;
    const percent = pkTugPercent(room);
    return (
      <section aria-label="红蓝对决" className={rootClass}>
        <div className="screen-pk-tug">
          {red ? (
            <div className="screen-pk-side screen-pk-side--red">
              <div className="screen-pk-side-head">
                <span className="screen-pk-team-tag screen-pk-team-tag--red">
                  <span
                    className={
                      red.participantCount > 0
                        ? "screen-pk-status-dot"
                        : "screen-pk-status-dot screen-pk-status-dot--idle"
                    }
                    aria-hidden="true"
                  />
                  RED TEAM
                </span>
                {red.isWinner ? (
                  <span className="screen-pk-winner-chip">冠军</span>
                ) : null}
              </div>
              <div>
                <p className="screen-pk-school">{red.schoolName}</p>
                <p className="screen-pk-class">{red.classDisplayName}</p>
              </div>
              <p className="screen-pk-score">
                {pkScoreOf(red, room.scoringMode)}
              </p>
              <div className="screen-pk-metrics">
                <span className="screen-pk-metric-pill">
                  参测 {red.participantCount} 人
                </span>
                <span className="screen-pk-metric-pill">
                  总 {red.totalJumps} 次
                </span>
                <span className="screen-pk-metric-pill">
                  人均 {red.avgJumps}
                </span>
              </div>
            </div>
          ) : null}
          <div className="screen-pk-vs" aria-hidden="true">
            <strong>VS</strong>
          </div>
          {blue ? (
            <div className="screen-pk-side screen-pk-side--blue">
              <div className="screen-pk-side-head">
                <span className="screen-pk-team-tag screen-pk-team-tag--blue">
                  <span
                    className={
                      blue.participantCount > 0
                        ? "screen-pk-status-dot"
                        : "screen-pk-status-dot screen-pk-status-dot--idle"
                    }
                    aria-hidden="true"
                  />
                  BLUE TEAM
                </span>
                {blue.isWinner ? (
                  <span className="screen-pk-winner-chip">冠军</span>
                ) : null}
              </div>
              <div>
                <p className="screen-pk-school">{blue.schoolName}</p>
                <p className="screen-pk-class">{blue.classDisplayName}</p>
              </div>
              <p className="screen-pk-score">
                {pkScoreOf(blue, room.scoringMode)}
              </p>
              <div className="screen-pk-metrics">
                <span className="screen-pk-metric-pill">
                  参测 {blue.participantCount} 人
                </span>
                <span className="screen-pk-metric-pill">
                  总 {blue.totalJumps} 次
                </span>
                <span className="screen-pk-metric-pill">
                  人均 {blue.avgJumps}
                </span>
              </div>
            </div>
          ) : (
            <div className="screen-pk-side">
              <p className="screen-pk-school">等待对方应战</p>
              <p className="screen-pk-class">凭 6 位邀请码加入后自动开赛</p>
            </div>
          )}
        </div>

        <div className="screen-pk-bar-wrap">
          <div className="screen-pk-bar-labels">
            <span>红方占比 {percent}%</span>
            <span>蓝方占比 {100 - percent}%</span>
          </div>
          <div className="screen-pk-bar" title="红蓝比分条">
            <span
              className="screen-pk-bar-red"
              style={{ width: `${percent}%` }}
            />
            <span className="screen-pk-bar-blue" />
            <span
              className="screen-pk-bar-divider"
              style={{ left: `${percent}%` }}
              aria-hidden="true"
            />
            {waveSide ? (
              <span
                className={
                  waveSide === "red"
                    ? "screen-pk-bar-wave screen-pk-bar-wave--red"
                    : "screen-pk-bar-wave screen-pk-bar-wave--blue"
                }
                aria-hidden="true"
              />
            ) : null}
          </div>
        </div>

        {finished ? (
          <ChampionBreakthrough
            room={room}
            ranked={ranked}
            onEnterPodium={() => setManualPodium(true)}
          />
        ) : null}
      </section>
    );
  }

  // 3–8 席火箭竞速赛道：每个参赛方按原始索引固定专属赛道色，领跑线取 #1 队伍的颜色。
  const colorById = new Map(
    room.participants.map((p, idx) => [
      p.id,
      LANE_COLORS[idx % LANE_COLORS.length] ?? "#fbbf24",
    ]),
  );
  const leader = ranked[0];
  const leaderColor = leader
    ? (colorById.get(leader.id) ?? "#fbbf24")
    : "#fbbf24";
  // 限制在 12%..98% 区间，火箭采用 translateX(-100%) 贴齐终点线，不会穿出赛道边界。
  const toRocketPercent = (score: number) =>
    Math.min(98, Math.max(12, Math.round((score / maxScore) * 98)));
  const leaderPercent = leader
    ? toRocketPercent(pkScoreOf(leader, room.scoringMode))
    : 12;

  return (
    <section aria-label="PK 竞速赛道" className={rootClass}>
      <div className="screen-pk-race-stage">
        <div className="screen-pk-race-header">
          <span>
            多班火箭竞速 ·{" "}
            {room.scoringMode === "total_jumps" ? "按总次数" : "按人均次数"}排名
          </span>
          {leader ? (
            <span style={{ color: leaderColor, fontWeight: 700 }}>
              当前领跑：{leader.schoolName} · {leader.classDisplayName}
            </span>
          ) : null}
        </div>
        <div className="screen-pk-race-tracks">
          {ranked.map((participant, index) => {
            const score = pkScoreOf(participant, room.scoringMode);
            const pct = toRocketPercent(score);
            const laneColor = colorById.get(participant.id) ?? "#38bdf8";
            const isLeader = index === 0;
            return (
              <div
                key={participant.id}
                className={
                  isLeader
                    ? "screen-pk-lane screen-pk-lane--leader"
                    : "screen-pk-lane"
                }
              >
                <span className="screen-pk-lane-rank">#{index + 1}</span>
                <div className="screen-pk-lane-name">
                  <strong>{participant.schoolName}</strong>
                  <span>{participant.classDisplayName}</span>
                </div>
                <div className="screen-pk-lane-track">
                  <span
                    className="screen-pk-lane-trail"
                    style={{
                      width: `${pct}%`,
                      background: `linear-gradient(90deg, transparent, ${laneColor})`,
                    }}
                  />
                  {isLeader ? (
                    <span
                      className="screen-pk-lead-line"
                      style={
                        {
                          left: `${leaderPercent}%`,
                          "--lead-color": leaderColor,
                        } as React.CSSProperties
                      }
                      aria-hidden="true"
                    >
                      <span className="screen-pk-lead-tag">LEAD</span>
                    </span>
                  ) : null}
                  <span
                    className="screen-pk-rocket"
                    style={{ left: `${pct}%` }}
                    aria-hidden="true"
                  >
                    {room.status === "running" ? (
                      <span className="screen-pk-rocket-flame" />
                    ) : null}
                    <RocketIcon color={laneColor} />
                  </span>
                </div>
                <div className="screen-pk-lane-score">
                  <strong>{score}</strong>
                  <span>
                    {participant.participantCount} 人 · 总{" "}
                    {participant.totalJumps}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {finished ? (
        <ChampionBreakthrough
          room={room}
          ranked={ranked}
          onEnterPodium={() => setManualPodium(true)}
        />
      ) : null}
    </section>
  );
}

function RocketIcon({ color }: { color: string }) {
  return (
    <svg width="28" height="18" viewBox="0 0 28 18" fill="none">
      <title>竞速火箭</title>
      <path
        d="M27 9C23.5 4.2 17.5 3 11 3H5L2 0.5V6L0 9L2 12V17.5L5 15H11C17.5 15 23.5 13.8 27 9Z"
        fill={color}
      />
      <circle cx="16.5" cy="9" r="2.6" fill="#0f172a" />
      <circle cx="16.5" cy="9" r="1.4" fill="#f8fafc" />
    </svg>
  );
}

function ChampionBreakthrough({
  room,
  ranked,
  onEnterPodium,
}: {
  room: RopePkRoom;
  ranked: RopePkRoom["participants"];
  onEnterPodium: () => void;
}) {
  const winners = ranked.filter((p) => p.isWinner);
  const champ = winners[0] ?? ranked[0];
  const scoreUnit = room.scoringMode === "total_jumps" ? "总次数" : "人均";
  return (
    <div className="screen-pk-breakthrough">
      <svg
        viewBox="0 0 1000 220"
        className="screen-pk-breakthrough-crack"
        aria-hidden="true"
      >
        <g stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round">
          <path d="M500 110 L180 15 M500 110 L60 120 M500 110 L220 210 M500 110 L820 20 M500 110 L940 125 M500 110 L780 205" />
          <circle cx="500" cy="110" r="18" fill="rgba(255,255,255,0.2)" />
        </g>
      </svg>
      <div className="screen-pk-breakthrough-info">
        <span className="screen-pk-breakthrough-kicker">
          CHAMPION BREAKTHROUGH
        </span>
        <h2 className="screen-pk-breakthrough-title">
          {winners.length > 0
            ? `冠军：${winners.map((w) => `${w.schoolName} · ${w.classDisplayName}`).join(" / ")}`
            : "本场 PK 结束，名次已锁定"}
        </h2>
        {champ ? (
          <p className="screen-pk-breakthrough-sub">
            {scoreUnit} {pkScoreOf(champ, room.scoringMode)} 次 · 参测{" "}
            {champ.participantCount} 人 · 总 {champ.totalJumps} 次
          </p>
        ) : null}
      </div>
      <div className="screen-pk-breakthrough-actions">
        <Button variant="primary" size="lg" onPress={onEnterPodium}>
          进入荣耀颁奖台 →
        </Button>
      </div>
    </div>
  );
}

function ScreenPkPodium({
  room,
  ranked,
  onBackToArena,
}: {
  room: RopePkRoom;
  ranked: RopePkRoom["participants"];
  onBackToArena?: (() => void) | undefined;
}) {
  const top3 = ranked.slice(0, 3);
  const medals = ["冠军", "亚军", "季军"] as const;
  return (
    <div className="screen-pk-podium">
      <div className="screen-pk-podium-head">
        <h2>荣耀颁奖台</h2>
        {onBackToArena ? (
          <Button variant="secondary" size="sm" onPress={onBackToArena}>
            返回赛况
          </Button>
        ) : null}
      </div>
      <div className="screen-pk-podium-stages">
        {top3.map((p, i) => (
          <div
            key={p.id}
            className={`screen-pk-podium-slot screen-pk-podium-slot--${i + 1}`}
          >
            <span className="screen-pk-podium-medal">{medals[i]}</span>
            <strong>{p.schoolName}</strong>
            <span>{p.classDisplayName}</span>
            <span className="screen-pk-podium-score">
              {pkScoreOf(p, room.scoringMode)}
            </span>
          </div>
        ))}
      </div>
      <ol className="screen-pk-podium-list">
        {ranked.map((participant, index) => (
          <li key={participant.id}>
            <span>
              第 {index + 1} 名 · {participant.schoolName} ·{" "}
              {participant.classDisplayName}
            </span>
            <strong>
              {pkScoreOf(participant, room.scoringMode)}（总{" "}
              {participant.totalJumps} 次）
            </strong>
          </li>
        ))}
      </ol>
    </div>
  );
}
