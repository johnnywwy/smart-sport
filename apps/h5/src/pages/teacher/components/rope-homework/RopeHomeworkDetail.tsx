import { Button, ProgressBar, Spinner } from "@heroui/react";
import { useState } from "react";
import { useSportTaskDetail } from "../../../../shared/hooks/mobile/use-teacher-sports";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { formatShanghaiDateTime } from "../../../student/components/today-tasks/TodayTasks";
import "./RopeHomeworkDetail.css";

/**
 * 作业完成明细（1:1 还原设计稿方案 B homeworkDetail，接真实运动任务详情）：
 * 头部卡含标题、完成人数、HeroUI 进度条与「一键催交 / 发送班级战报」（敬请期待）；
 * 下方学生行按已达标/未交着色。
 */
export function RopeHomeworkDetail({
  taskId,
}: {
  taskId: string;
  onBack?: () => void;
}) {
  const detail = useSportTaskDetail(taskId);
  const [showAll, setShowAll] = useState(false);

  const comingSoon = (name: string) =>
    useApiEvents
      .getState()
      .notifySuccess(`「${name}」正在开发中，敬请期待`, "敬请期待");

  if (detail.isPending) {
    return (
      <p className="rope-homework-detail-state" role="status">
        <Spinner size="sm" /> 正在加载作业完成情况…
      </p>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <div className="rope-homework-detail-state" role="alert">
        <span>作业明细加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => void detail.refetch()}
        >
          重试
        </Button>
      </div>
    );
  }

  const task = detail.data;
  const unit = task.requirementType === "duration" ? "秒" : "次";
  const expected = task.deliveries.reduce((sum, d) => sum + d.expectedCount, 0);
  const completed = task.deliveries.reduce(
    (sum, d) => sum + d.completedCount,
    0,
  );
  const missing = Math.max(0, expected - completed);
  const pct = expected > 0 ? Math.round((completed / expected) * 100) : 0;
  const title =
    task.label || `${task.sportItemName} · ${task.requirementValue}${unit}`;
  const classNames = task.deliveries.map((d) => d.className).join("、");
  const visibleStudents = showAll ? task.students : task.students.slice(0, 12);

  return (
    <section className="rope-homework-detail" aria-label="作业完成明细">
      <div className="rope-homework-detail-card">
        <h2>{title}</h2>
        <p className="rope-homework-detail-meta">
          {classNames} · {completed}/{expected} 人已完成 · 截止{" "}
          {formatShanghaiDateTime(task.deadline)}
        </p>
        <ProgressBar.Root
          aria-label={`完成进度 ${pct}%`}
          value={pct}
          minValue={0}
          maxValue={100}
          color="success"
          className="rope-homework-detail-bar"
        >
          <ProgressBar.Track className="rope-homework-detail-track">
            <ProgressBar.Fill className="rope-homework-detail-fill" />
          </ProgressBar.Track>
        </ProgressBar.Root>
        <div className="rope-homework-detail-actions">
          <Button
            variant="ghost"
            className="rope-homework-detail-btn rope-homework-detail-btn--primary"
            onPress={() => comingSoon("一键催交家长推送")}
          >
            一键催交（{missing}）
          </Button>
          <Button
            variant="ghost"
            className="rope-homework-detail-btn rope-homework-detail-btn--secondary"
            onPress={() => comingSoon("发送班级跳绳战报")}
          >
            发送班级战报
          </Button>
        </div>
      </div>

      <div className="rope-homework-detail-list">
        {visibleStudents.length === 0 ? (
          <p className="rope-homework-detail-state">暂无学生完成明细。</p>
        ) : (
          visibleStudents.map((student) => {
            const reached =
              student.completed ||
              student.submittedValue >= task.requirementValue;
            return (
              <div
                key={`${student.deliveryId}-${student.studentId}`}
                className="rope-homework-detail-row"
              >
                <div className="rope-homework-detail-row-main">
                  <strong>{student.name}</strong>
                  <span>
                    {student.className} ·{" "}
                    {student.submittedValue > 0
                      ? `已完成 · ${student.submittedValue} ${unit}`
                      : "未提交"}
                  </span>
                </div>
                <span
                  className={
                    reached
                      ? "rope-homework-detail-badge rope-homework-detail-badge--done"
                      : "rope-homework-detail-badge"
                  }
                >
                  {reached ? "已达标" : "未交"}
                </span>
              </div>
            );
          })
        )}
      </div>

      {task.students.length > visibleStudents.length ? (
        <Button
          variant="ghost"
          className="rope-homework-detail-more"
          onPress={() => setShowAll(true)}
        >
          查看全部 {task.students.length} 名学生
        </Button>
      ) : null}
    </section>
  );
}
