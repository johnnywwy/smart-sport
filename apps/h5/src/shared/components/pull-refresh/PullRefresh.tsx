import { Spinner } from "@heroui/react";
import { type ReactNode, useRef, useState } from "react";
import "./PullRefresh.css";

const THRESHOLD = 72;

/**
 * 下拉刷新（T-211）：触摸下拉超过阈值后回调 onRefresh，
 * 刷新中显示加载圈。纯触摸手势不冒充点击控件；键盘与自动刷新由
 * 调用方的查询失效（TanStack Query）承担，本组件不渲染原生控件。
 * 仅在滚动容器顶部时生效，避免与页面滚动打架。
 */
export function PullRefresh({
  onRefresh,
  children,
}: {
  onRefresh: () => Promise<unknown> | unknown;
  children: ReactNode;
}) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);

  const onTouchStart = (event: React.TouchEvent) => {
    if (refreshing) return;
    const el = event.currentTarget as HTMLElement;
    if (el.scrollTop > 0) return;
    startY.current = event.touches[0]?.clientY ?? null;
  };
  const onTouchMove = (event: React.TouchEvent) => {
    if (startY.current === null || refreshing) return;
    const dy = (event.touches[0]?.clientY ?? 0) - startY.current;
    if (dy > 0) setPull(Math.min(dy, THRESHOLD));
  };
  const onTouchEnd = async () => {
    const triggered = pull >= THRESHOLD;
    startY.current = null;
    setPull(0);
    if (!triggered || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section
      aria-label="下拉刷新区域"
      data-gesture="pull-refresh"
      className="h5-pull-refresh"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      {(pull > 0 || refreshing) && (
        <div className="h5-pull-refresh-tip" role="status">
          <Spinner size="sm" />
          <span>
            {refreshing
              ? "正在刷新…"
              : pull >= THRESHOLD
                ? "松开刷新"
                : "下拉刷新"}
          </span>
        </div>
      )}
      {children}
    </section>
  );
}
