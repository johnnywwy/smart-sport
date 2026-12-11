import { Button, Spinner } from "@heroui/react";
import type { StudentTodayTaskItem } from "@smart-sport/contracts";
import { useState } from "react";
import {
  useStudentToday,
  useSubmitSport,
} from "../../../../shared/hooks/mobile/use-student-sports";
import { SportSubmitDialog } from "../sport-submit-dialog/SportSubmitDialog";
import "./TodayTasks.css";

/** 上海时区可读时间（截止与记录时间共用口径）。 */
export function formatShanghaiDateTime(iso: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

/** 次数显示“次”，时长显示“秒”；与字典单位口径一致。 */
export function unitOf(item: Pick<StudentTodayTaskItem, "requirementType">) {
  return item.requirementType === "duration" ? "秒" : "次";
}

/**
 * 学生今日任务（T-222）：只展示实际下发给我班的任务与本人累计；
 * 未达标且仍可提交时显示“去打卡”，已完成或截止后不再允许提交。
 */
export function TodayTasks({ compact = false }: { compact?: boolean }) {
  const query = useStudentToday();
  const submit = useSubmitSport();
  const [target, setTarget] = useState<StudentTodayTaskItem | null>(null);

  if (query.isLoading) {
    return (
      <p className="today-tasks-state" role="status">
        <Spinner size="sm" /> 正在加载今日任务…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="today-tasks-state" role="alert">
        <span>今日任务加载失败。</span>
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
    return <p className="today-tasks-empty">今天暂时没有运动任务。</p>;
  }

  return (
    <>
      <ul
        className={
          compact
            ? "today-tasks-list today-tasks-list--compact"
            : "today-tasks-list"
        }
      >
        {items.map((item) => {
          const unit = unitOf(item);
          const remaining = Math.max(
            item.requirementValue - item.submittedValue,
            0,
          );
          return (
            <li key={item.deliveryId} className="today-task">
              <div className="today-task-main">
                <div className="today-task-head">
                  <span className="today-task-name">
                    {item.sportItemName}
                    {item.label ? (
                      <span className="today-task-label"> · {item.label}</span>
                    ) : null}
                  </span>
                  {item.completed ? (
                    <span className="today-task-done">已完成</span>
                  ) : item.canSubmit ? (
                    <span className="today-task-pending">未完成</span>
                  ) : (
                    <span className="today-task-closed">已截止</span>
                  )}
                </div>
                <p className="today-task-meta">
                  已完成 {item.submittedValue}
                  {unit} / 要求 {item.requirementValue}
                  {unit}
                  {item.className ? ` · ${item.className}` : ""}
                </p>
                <p className="today-task-meta">
                  截止 {formatShanghaiDateTime(item.deadline)}
                  {!item.completed && item.canSubmit
                    ? ` · 还差 ${remaining}${unit}`
                    : ""}
                </p>
              </div>
              {!item.completed && item.canSubmit ? (
                <Button
                  size="sm"
                  className="today-task-action"
                  onPress={() => {
                    submit.reset();
                    setTarget(item);
                  }}
                >
                  去打卡
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <SportSubmitDialog
        open={target !== null}
        title={target ? `${target.sportItemName}打卡` : "运动打卡"}
        unit={target ? unitOf(target) : "次"}
        pending={submit.isPending}
        error={
          submit.isError
            ? submit.error instanceof Error
              ? submit.error.message
              : "提交失败，请稍后重试。"
            : null
        }
        onClose={() => {
          if (!submit.isPending) {
            setTarget(null);
            submit.reset();
          }
        }}
        onSubmit={(value) => {
          if (!target) return;
          submit.mutate(
            { deliveryId: target.deliveryId, value },
            {
              onSuccess: () => {
                setTarget(null);
              },
            },
          );
        }}
      />
    </>
  );
}
