import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import {
  useMySportTasks,
  useSportTaskDetail,
} from "../../../../shared/hooks/mobile/use-teacher-sports";
import { formatShanghaiDateTime } from "../../../student/components/today-tasks/TodayTasks";
import "./SportTasks.css";

/**
 * 教师已布置的运动任务（T-223）：只列本人发布的任务，点开看各班进度与
 * 学生明细；完成口径与学生端打卡累计一致，不在前端另算。
 */
export function SportTasks({
  onOpenTask,
}: {
  onOpenTask?: (taskId: string) => void;
} = {}) {
  const query = useMySportTasks();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detail = useSportTaskDetail(selectedId);

  if (query.isLoading) {
    return (
      <p className="sport-tasks-state" role="status">
        <Spinner size="sm" /> 正在加载已布置任务…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="sport-tasks-state" role="alert">
        <span>运动任务加载失败。</span>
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
  if (items.length === 0) {
    return (
      <p className="sport-tasks-empty">
        还没布置过运动任务，上方可以新建第一项。
      </p>
    );
  }

  return (
    <section aria-label="我布置的运动任务">
      <CellGroup>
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
          return (
            <Cell
              key={item.id}
              title={`${item.sportItemName} · ${item.requirementValue}${unit}`}
              value={`${completed}/${expected || 0} 人完成`}
              description={`截止 ${formatShanghaiDateTime(item.deadline)}${item.label ? ` · ${item.label}` : ""}`}
              onPress={() => {
                if (onOpenTask) onOpenTask(item.id);
                else
                  setSelectedId((current) =>
                    current === item.id ? null : item.id,
                  );
              }}
            />
          );
        })}
      </CellGroup>
      {selectedId ? (
        detail.isLoading ? (
          <p className="sport-tasks-state" role="status">
            <Spinner size="sm" /> 正在加载任务进度…
          </p>
        ) : detail.isError ? (
          <div className="sport-tasks-state" role="alert">
            <span>任务进度加载失败。</span>
            <Button
              variant="secondary"
              size="sm"
              onPress={() => void detail.refetch()}
            >
              重试
            </Button>
          </div>
        ) : detail.data ? (
          <div className="sport-task-detail">
            <h3 className="sport-task-detail-title">
              {detail.data.sportItemName}进度
            </h3>
            <CellGroup>
              {detail.data.deliveries.map((d) => (
                <Cell
                  key={d.id}
                  title={d.className}
                  value={`${d.completedCount}/${d.expectedCount} 人完成`}
                  description={`已交 ${d.submittedCount} 人`}
                />
              ))}
            </CellGroup>
            {detail.data.students.length > 0 ? (
              <>
                <p className="sport-task-detail-subtitle">学生明细</p>
                <CellGroup>
                  {detail.data.students.map((s) => {
                    const unit =
                      detail.data.requirementType === "duration" ? "秒" : "次";
                    return (
                      <Cell
                        key={`${s.deliveryId}-${s.studentId}`}
                        title={s.name}
                        value={s.completed ? "已完成" : "未完成"}
                        description={`${s.className} · 已交 ${s.submittedValue}${unit}${s.lastSubmittedAt ? ` · ${formatShanghaiDateTime(s.lastSubmittedAt)}` : ""}`}
                      />
                    );
                  })}
                </CellGroup>
              </>
            ) : null}
          </div>
        ) : null
      ) : null}
    </section>
  );
}
