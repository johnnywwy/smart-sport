import { Button, Spinner } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import { useGuardianRopeRecords } from "../../../../shared/hooks/mobile/use-rope-student";
import "./ChildScores.css";

/**
 * 选中孩子的跳绳成长统计与记录（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 纯翡翠绿三栏统计 Hero（单场最高 / 累计场次 / 累计总跳数）+ 白色跳绳历史列表。
 */
export function ChildScores({ child }: { child: GuardianChild }) {
  const query = useGuardianRopeRecords(child.schoolId, child.studentIndexId);

  if (query.isPending) {
    return (
      <p className="child-scores-state" role="status">
        <Spinner size="sm" /> 正在加载跳绳记录…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="child-scores-state" role="alert">
        <span>跳绳记录加载失败，请下拉刷新重试。</span>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => void query.refetch()}
        >
          重新加载
        </Button>
      </div>
    );
  }

  const items = query.data?.items ?? [];
  const best = items.length > 0 ? Math.max(...items.map((r) => r.jumps)) : 0;
  const totalJumps = items.reduce((s, r) => s + r.jumps, 0);

  return (
    <div className="child-scores-wrap">
      <section className="child-scores-hero" aria-label="孩子跳绳成长统计">
        <p className="child-scores-hero-sub">
          {child.studentName}（{child.schoolName}）· 跳绳成长统计
        </p>
        <div className="child-scores-stats">
          <div className="child-scores-stat">
            <strong>{best}</strong>
            <span>单场最高(次)</span>
          </div>
          <div className="child-scores-stat">
            <strong>{items.length}</strong>
            <span>累计场次</span>
          </div>
          <div className="child-scores-stat">
            <strong>{totalJumps.toLocaleString()}</strong>
            <span>累计总跳数</span>
          </div>
        </div>
      </section>

      {items.length === 0 ? (
        <p className="child-scores-empty">
          还没有跳绳记录，孩子参与课堂跳绳或完成作业打卡后将自动同步到这里。
        </p>
      ) : (
        <ul className="child-scores-list">
          {items.map((item) => (
            <li key={item.id} className="child-scores-row">
              <div className="child-scores-main">
                <span className="child-scores-name">{item.sessionTitle}</span>
                <span className="child-scores-raw">
                  断绳 {item.trips} 次 · 用时 {item.durationSec} 秒
                </span>
              </div>
              <span className="child-scores-score">{item.jumps} 次</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
