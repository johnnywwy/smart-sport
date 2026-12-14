import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { useStudentRopeRecords } from "../../../../shared/hooks/mobile/use-rope-student";
import { SportRecords } from "../sport-records/SportRecords";
import "./StudentScores.css";

/**
 * 学生「记录」Tab（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 纯翡翠绿跳绳成长统计 Hero（单场最高 / 累计场次 / 累计总跳数）+ 双段切换（跳绳历史记录 | 作业打卡记录）。
 */
export function StudentScores() {
  const [tab, setTab] = useState<"rope" | "homework">("rope");
  const query = useStudentRopeRecords(1);

  if (query.isPending) {
    return (
      <p className="student-scores-state" role="status">
        <Spinner size="sm" /> 正在加载跳绳记录…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="student-scores-state" role="alert">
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
    <div className="student-scores-body">
      <section className="student-scores-hero" aria-label="我的跳绳成长统计">
        <p className="student-scores-hero-sub">我的跳绳成长统计</p>
        <div className="student-scores-stats">
          <div className="student-scores-stat">
            <strong>{best}</strong>
            <span>单场最高(次)</span>
          </div>
          <div className="student-scores-stat">
            <strong>{items.length}</strong>
            <span>累计场次</span>
          </div>
          <div className="student-scores-stat">
            <strong>{totalJumps.toLocaleString()}</strong>
            <span>累计总跳数</span>
          </div>
        </div>
      </section>

      <div
        className="student-scores-seg"
        role="tablist"
        aria-label="记录类型切换"
      >
        <Button
          variant="ghost"
          className={
            tab === "rope"
              ? "student-scores-seg-btn student-scores-seg-btn--active"
              : "student-scores-seg-btn"
          }
          onPress={() => setTab("rope")}
        >
          跳绳历史记录
        </Button>
        <Button
          variant="ghost"
          className={
            tab === "homework"
              ? "student-scores-seg-btn student-scores-seg-btn--active"
              : "student-scores-seg-btn"
          }
          onPress={() => setTab("homework")}
        >
          作业打卡记录
        </Button>
      </div>

      {tab === "rope" ? (
        items.length === 0 ? (
          <p className="student-scores-empty">
            还没有跳绳历史记录，去底部「跳绳」参与班级场次后将在这里汇总。
          </p>
        ) : (
          <ul className="student-scores-list">
            {items.map((item) => (
              <li key={item.id} className="student-scores-row">
                <div className="student-scores-main">
                  <span className="student-scores-name">
                    {item.sessionTitle}
                  </span>
                  <span className="student-scores-raw">
                    断绳 {item.trips} 次 · 用时 {item.durationSec} 秒
                  </span>
                </div>
                <span className="student-scores-score">{item.jumps} 次</span>
              </li>
            ))}
          </ul>
        )
      ) : (
        <SportRecords />
      )}
    </div>
  );
}
