import {
  rankStudents,
  type ScreenLayout,
  type ScreenSessionView,
  totalJumps,
} from "../../screen-state";
import "./ScreenLive.css";

/**
 * 大屏实时视图（T-237）：五种排版共用同一份脱敏快照，只做计数展示。
 * 50 人同屏：气泡按次数决定高度，频谱 50 柱按名次，蜂窝/卡片网格，排行列表。
 * 本组件不展示姓名、学号、证件与手机号（快照里也没有）。
 */
export function ScreenLive({
  session,
  layout,
}: {
  session: ScreenSessionView;
  layout: ScreenLayout;
}) {
  const ranked = rankStudents(session.students);
  const max = Math.max(1, ranked[0]?.jumps ?? 1);
  const total = totalJumps(ranked);
  const activeCount = ranked.filter((s) => s.jumps > 0).length;

  const summaryBar = (
    <div className="screen-live-summary">
      <span>
        全班总次数 <strong>{total}</strong>
      </span>
      <span>
        活跃跳绳 <strong>{activeCount}</strong> / {ranked.length} 人
      </span>
      <span>
        当前最高 <strong>{ranked[0]?.jumps ?? 0}</strong> 次
      </span>
    </div>
  );

  if (layout === "bubble") {
    return (
      <div className="screen-live-wrap">
        {summaryBar}
        <div className="screen-live screen-live--bubble" title="气泡排版">
          {ranked.map((s, i) => {
            const topClass =
              i === 0
                ? "screen-bubble screen-bubble--top1"
                : i === 1
                  ? "screen-bubble screen-bubble--top2"
                  : i === 2
                    ? "screen-bubble screen-bubble--top3"
                    : "screen-bubble";
            return (
              <span
                key={s.studentId}
                className={topClass}
                style={{
                  height: `${Math.max(48, (s.jumps / max) * 240)}px`,
                }}
              >
                <span className="screen-bubble-rank">#{i + 1}</span>
                <span>{s.jumps}</span>
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  if (layout === "spectrum") {
    return (
      <div className="screen-live-wrap">
        {summaryBar}
        <div className="screen-live screen-live--spectrum" title="频谱排版">
          {ranked.slice(0, 50).map((s, i) => (
            <span
              key={s.studentId}
              className={i < 5 ? "screen-bar screen-bar--hot" : "screen-bar"}
              style={{ height: `${Math.max(10, (s.jumps / max) * 250)}px` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (layout === "ranking") {
    return (
      <div className="screen-live-wrap">
        {summaryBar}
        <ol className="screen-ranking" title="排行列表">
          {ranked.map((s, i) => (
            <li key={s.studentId}>
              <span>第 {i + 1} 名</span>
              <span className="screen-ranking-bar-track">
                <span
                  className="screen-ranking-bar-fill"
                  style={{
                    display: "block",
                    width: `${Math.max(4, (s.jumps / max) * 100)}%`,
                  }}
                />
              </span>
              <span className="screen-ranking-jumps">{s.jumps} 次</span>
              <span className="screen-ranking-trips">断绳 {s.trips}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const gridClass =
    layout === "honeycomb" ? "screen-live--honeycomb" : "screen-live--cards";
  return (
    <div className="screen-live-wrap">
      {summaryBar}
      <div className={`screen-live ${gridClass}`} title={layout}>
        {ranked.map((s, i) => (
          <div
            key={s.studentId}
            className={i < 3 ? "screen-tile screen-tile--top" : "screen-tile"}
          >
            <span
              className={
                s.jumps > 0
                  ? "screen-tile-dot screen-tile-dot--active"
                  : "screen-tile-dot"
              }
              aria-hidden="true"
            />
            <span className="screen-tile-rank">#{i + 1}</span>
            <strong>{s.jumps}</strong>
            <span className="screen-tile-sub">断绳 {s.trips}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
