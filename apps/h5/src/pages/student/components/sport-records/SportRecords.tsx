import { Button, Spinner } from "@heroui/react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { InfiniteList } from "../../../../shared/components/infinite-list/InfiniteList";
import { useStudentRecords } from "../../../../shared/hooks/mobile/use-student-sports";
import { formatShanghaiDateTime } from "../today-tasks/TodayTasks";
import "./SportRecords.css";

/**
 * 我的运动记录（T-222）：本人每次打卡提交的真实流水，按提交时间倒序
 * 无限滚动；每行只显示项目、数值、班级与提交时间。
 */
export function SportRecords() {
  const query = useStudentRecords();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const hasNext = query.hasNextPage ?? false;

  if (query.isLoading) {
    return (
      <p className="sport-records-state" role="status">
        <Spinner size="sm" /> 正在加载运动记录…
      </p>
    );
  }
  if (query.isError && items.length === 0) {
    return (
      <div className="sport-records-state" role="alert">
        <span>运动记录加载失败。</span>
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
  if (items.length === 0) {
    return (
      <p className="sport-records-empty">
        还没有运动记录，完成今日任务后会显示在这里。
      </p>
    );
  }

  return (
    <section aria-label="我的运动记录">
      <CellGroup>
        {items.map((item) => (
          <Cell
            key={item.id}
            title={item.sportItemName}
            value={`${item.value}${item.requirementType === "duration" ? "秒" : "次"}`}
            description={`${item.className} · ${formatShanghaiDateTime(item.submittedAt)}`}
          />
        ))}
      </CellGroup>
      <InfiniteList
        hasNext={hasNext}
        isLoading={query.isFetchingNextPage}
        isError={query.isError && items.length > 0}
        onLoadMore={() => void query.fetchNextPage()}
        onRetry={() => void query.refetch()}
      />
    </section>
  );
}
