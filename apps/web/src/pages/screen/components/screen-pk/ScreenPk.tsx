import type { RopePkRoom } from "@smart-sport/contracts";
import {
  pkLayoutKind,
  pkRanked,
  pkScoreOf,
  pkTugPercent,
} from "../../screen-pk-state";
import "./ScreenPk.css";

/**
 * 大屏 PK 视图（T-240）：2 席红蓝火花拉锯（双边成员数矩阵只展示聚合人数），
 * 3–8 席横向竞速赛道按计分口径排序；finished 显示领奖台与胜方礼花。
 * 只渲染脱敏聚合（校名、班级展示名、人数、总/人均次数），不渲染学生明细。
 */
export function ScreenPk({ room }: { room: RopePkRoom }) {
  const ranked = pkRanked(room);
  const maxScore = Math.max(
    1,
    ...ranked.map((p) => pkScoreOf(p, room.scoringMode)),
  );
  const finished = room.status === "finished";

  if (pkLayoutKind(room) === "duo") {
    const [red, blue] = room.participants;
    const percent = pkTugPercent(room);
    return (
      <section aria-label="红蓝对决" className="screen-pk">
        <div className="screen-pk-tug">
          {red ? (
            <div className="screen-pk-side screen-pk-side--red">
              <p>{red.schoolName}</p>
              <p>{red.classDisplayName}</p>
              <p className="screen-pk-score">
                {pkScoreOf(red, room.scoringMode)}
              </p>
              <p>
                {red.participantCount} 人 · 总 {red.totalJumps} 次 · 人均{" "}
                {red.avgJumps}
              </p>
              {red.isWinner ? <p>胜方</p> : null}
            </div>
          ) : null}
          <div aria-hidden="true">
            <strong>VS</strong>
          </div>
          {blue ? (
            <div className="screen-pk-side screen-pk-side--blue">
              <p>{blue.schoolName}</p>
              <p>{blue.classDisplayName}</p>
              <p className="screen-pk-score">
                {pkScoreOf(blue, room.scoringMode)}
              </p>
              <p>
                {blue.participantCount} 人 · 总 {blue.totalJumps} 次 · 人均{" "}
                {blue.avgJumps}
              </p>
              {blue.isWinner ? <p>胜方</p> : null}
            </div>
          ) : (
            <div className="screen-pk-side">
              <p>等待对方应战</p>
              <p>凭邀请码加入后自动开赛</p>
            </div>
          )}
        </div>
        <div className="screen-pk-bar" title="红蓝比分条">
          <span
            className="screen-pk-bar-red"
            style={{ width: `${percent}%` }}
          />
          <span className="screen-pk-bar-blue" />
        </div>
        {finished ? <ScreenPkPodium room={room} ranked={ranked} /> : null}
      </section>
    );
  }

  return (
    <section aria-label="PK 竞速赛道" className="screen-pk">
      {ranked.map((participant, index) => (
        <div key={participant.id} className="screen-pk-lane">
          <span>第 {index + 1} 道</span>
          <span>
            {participant.schoolName} · {participant.classDisplayName}
          </span>
          <span
            className="screen-pk-lane-bar"
            style={{
              width: `${Math.max(
                4,
                (pkScoreOf(participant, room.scoringMode) / maxScore) * 420,
              )}px`,
            }}
          />
          <strong>{pkScoreOf(participant, room.scoringMode)}</strong>
          <span>
            {participant.participantCount} 人 · 总 {participant.totalJumps} 次
          </span>
          {participant.isWinner ? <strong>胜方</strong> : null}
        </div>
      ))}
      {finished ? <ScreenPkPodium room={room} ranked={ranked} /> : null}
    </section>
  );
}

function ScreenPkPodium({
  room,
  ranked,
}: {
  room: RopePkRoom;
  ranked: RopePkRoom["participants"];
}) {
  const winners = ranked.filter((p) => p.isWinner);
  return (
    <div className="screen-pk-podium">
      <p className="screen-pk-confetti" aria-hidden="true">
        ✦ ✧ · ✦ · ✧ ✦
      </p>
      <p>
        {winners.length > 0
          ? `冠军：${winners.map((p) => p.schoolName).join("、")}`
          : "比赛结束，名次已锁定"}
      </p>
      <ol>
        {ranked.map((participant, index) => (
          <li key={participant.id}>
            第 {index + 1} 名 · {participant.schoolName} ·{" "}
            {participant.classDisplayName} ·{" "}
            {pkScoreOf(participant, room.scoringMode)}
          </li>
        ))}
      </ol>
    </div>
  );
}
