import { Button, Spinner } from "@heroui/react";
import { useMySportTasks } from "../../../../shared/hooks/mobile/use-teacher-sports";
import { formatShanghaiDateTime } from "../../../student/components/today-tasks/TodayTasks";
import "./SportTasks.css";

/**
 * 我布置过的作业（1:1 还原设计稿方案 B Tab 2 homework）：
 * 单张圆角白卡内含标题「我布置过的作业（N）」与分隔列表，右侧翡翠绿「已完成/应交 ›」。
 */
export function SportTasks({
  onOpenTask,
}: {
  onOpenTask?: (taskId: string) => void;
} = {}) {
  const query = useMySportTasks();

  if (query.isLoading) {
    return (
      <p className="sport-tasks-state" role="status">
        <Spinner size="sm" /> 正在加载已布置作业…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="sport-tasks-state" role="alert">
        <span>跳绳作业加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => void query.refetch()}
        >
          重试
        </Button>
      </div>
    );
  }

  const items = query.data?.items ?? [];

  return (
    <section className="sport-tasks-card" aria-label="我布置过的作业">
      <h2 className="sport-tasks-heading">我布置过的作业（{items.length}）</h2>
      {items.length === 0 ? (
        <p className="sport-tasks-empty">
          还没布置过跳绳作业，点击上方「+ 发布新跳绳作业」即可下发。
        </p>
      ) : (
        <div className="sport-tasks-list">
          {items.map((item) => {
            const expected = item.deliveries.reduce(
              (s, d) => s + d.expectedCount,
              0,
            );
            const completed = item.deliveries.reduce(
              (s, d) => s + d.completedCount,
              0,
            );
            const unit = item.requirementType === "duration" ? "秒" : "次";
            const title =
              item.label ||
              `${item.sportItemName}（≥${item.requirementValue}${unit}）`;
            const classNames = item.deliveries
              .map((d) => d.className)
              .join("、");
            return (
              <Button
                key={item.id}
                variant="ghost"
                className="sport-tasks-row"
                onPress={() => onOpenTask?.(item.id)}
              >
                <span className="sport-tasks-row-main">
                  <strong>{title}</strong>
                  <span>
                    {classNames} · 截止 {formatShanghaiDateTime(item.deadline)}
                  </span>
                </span>
                <span className="sport-tasks-row-right">
                  <strong className="tabular-nums">
                    {completed}/{expected}
                  </strong>
                  <span aria-hidden="true">›</span>
                </span>
              </Button>
            );
          })}
        </div>
      )}
    </section>
  );
}
