import { Button, Spinner } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { useGuardianToday } from "../../../../shared/hooks/mobile/use-teacher-sports";
import { formatShanghaiDateTime } from "../../../student/components/today-tasks/TodayTasks";
import "./ChildSportsToday.css";

/**
 * 家长看选中孩子的今日运动情况（T-223）：按绑定关系解析，只读展示
 * 项目、累计与要求、完成状态；不提供代提交入口，也不展示其他孩子数据。
 */
export function ChildSportsToday({ child }: { child: GuardianChild }) {
  const query = useGuardianToday(child.schoolId, child.studentIndexId);

  if (query.isLoading) {
    return (
      <p className="child-sports-today-state" role="status">
        <Spinner size="sm" /> 正在加载今日运动情况…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="child-sports-today-state" role="alert">
        <span>{child.studentName}的今日运动情况加载失败。</span>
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
  const data = query.data;
  const items = data?.items ?? [];
  return (
    <section aria-label={`${child.studentName}今日运动情况`}>
      <div className="child-sports-today-head">
        <h2>{child.studentName}今日运动</h2>
        <span className="child-sports-today-week">
          本周已运动 {data?.weekSportDays ?? 0} 天
        </span>
      </div>
      {items.length === 0 ? (
        <p className="child-sports-today-empty">
          今天还没有下发到该班级的运动任务。
        </p>
      ) : (
        <CellGroup>
          {items.map((item) => {
            const unit = item.requirementType === "duration" ? "秒" : "次";
            return (
              <Cell
                key={item.deliveryId}
                title={item.sportItemName}
                value={item.completed ? "已完成" : "未完成"}
                description={`已交 ${item.submittedValue}${unit} / 要求 ${item.requirementValue}${unit} · ${item.className} · 截止 ${formatShanghaiDateTime(item.deadline)}`}
              />
            );
          })}
        </CellGroup>
      )}
      <p className="child-sports-today-hint">
        打卡由孩子本人完成，家长这里只看进度。
      </p>
    </section>
  );
}
