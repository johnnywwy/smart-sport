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
  const max = ranked[0]?.jumps ?? 1;
  if (layout === "bubble") {
    return (
      <div className="screen-live screen-live--bubble" title="气泡排版">
        {ranked.map((s, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: 静态按名次渲染，位置即身份
            key={`bubble-${i}`}
            className="screen-bubble"
            style={{ height: `${Math.max(36, (s.jumps / max) * 220)}px` }}
          >
            {s.jumps}
          </span>
        ))}
      </div>
    );
  }
  if (layout === "spectrum") {
    return (
      <div className="screen-live screen-live--spectrum" title="频谱排版">
        {ranked.slice(0, 50).map((s, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: 静态按名次渲染，位置即身份
            key={`bar-${i}`}
            className="screen-bar"
            style={{ height: `${Math.max(6, (s.jumps / max) * 240)}px` }}
          />
        ))}
      </div>
    );
  }
  if (layout === "ranking") {
    return (
      <ol className="screen-ranking" title="排行列表">
        {ranked.map((s, i) => (
          <li key={s.studentId}>
            <span>第 {i + 1} 名</span>
            <span>{s.jumps} 次</span>
            <span>断绳 {s.trips}</span>
          </li>
        ))}
      </ol>
    );
  }
  const gridClass =
    layout === "honeycomb" ? "screen-live--honeycomb" : "screen-live--cards";
  return (
    <div className={`screen-live ${gridClass}`} title={layout}>
      {ranked.map((s) => (
        <div key={s.studentId} className="screen-tile">
          <strong>{s.jumps}</strong>
          <span>断绳 {s.trips}</span>
        </div>
      ))}
      <p className="screen-total">全班总次数 {totalJumps(ranked)}</p>
    </div>
  );
}
