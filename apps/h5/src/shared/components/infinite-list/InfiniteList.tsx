import { Button, Spinner } from "@heroui/react";
import { useEffect, useRef } from "react";
import "./InfiniteList.css";

/**
 * 无限滚动列表（T-211）：哨兵进入视口时回调 onLoadMore，
 * 基于 TanStack Query 分页查询；加载中显示骨架圈，没有更多时显示提示。
 * 底部“加载更多”按钮为无障碍兜底（键盘/读屏），走 HeroUI Button。
 */
export function InfiniteList({
  hasNext,
  isLoading,
  isError,
  onLoadMore,
  onRetry,
}: {
  hasNext: boolean;
  isLoading: boolean;
  isError?: boolean;
  onLoadMore: () => void;
  onRetry?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !hasNext || isLoading) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadMore();
      },
      { rootMargin: "240px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNext, isLoading, onLoadMore]);

  return (
    <div className="h5-infinite-list">
      <div ref={ref} className="h5-infinite-list-sentinel" aria-hidden="true" />
      {isError ? (
        <div className="h5-infinite-list-tip" role="alert">
          <span>加载失败。</span>
          {onRetry ? (
            <Button variant="secondary" size="sm" onPress={onRetry}>
              重试
            </Button>
          ) : null}
        </div>
      ) : isLoading ? (
        <div className="h5-infinite-list-tip" role="status">
          <Spinner size="sm" /> 正在加载…
        </div>
      ) : hasNext ? (
        <div className="h5-infinite-list-tip">
          <Button variant="secondary" size="sm" onPress={onLoadMore}>
            加载更多
          </Button>
        </div>
      ) : (
        <p className="h5-infinite-list-tip">没有更多了</p>
      )}
    </div>
  );
}
