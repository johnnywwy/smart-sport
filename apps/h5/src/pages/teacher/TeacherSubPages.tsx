import { Button, Spinner } from "@heroui/react";
import type { TodoType } from "@smart-sport/contracts";
import { useNavigate } from "react-router";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import {
  useApproveTodo,
  useMobileTodos,
  useRejectTodo,
} from "../../shared/hooks/mobile/use-mobile-extras";
import { useMySportTasks } from "../../shared/hooks/mobile/use-teacher-sports";
import { useApiEvents } from "../../shared/stores/api-events";
import { useSession } from "../../shared/stores/session";
import { formatShanghaiDateTime } from "../student/components/today-tasks/TodayTasks";
import "./TeacherSubPages.css";

const TODO_TYPE_LABELS: Record<TodoType, string> = {
  transfer_confirm: "转学确认",
  promotion_confirm: "升学确认",
  subscription_review: "服务审核",
  tenant_delivery_confirm: "开通确认",
  agent_grant_renewal: "授权续期",
};

/** 待办审批二级子页（1:1 还原设计稿方案 B，接真实 /api/v1/todos）。 */
export function TeacherTodosPage() {
  const navigate = useNavigate();
  const identity = useSession((s) => s.currentIdentity);
  const query = useMobileTodos();
  const approve = useApproveTodo();
  const reject = useRejectTodo();

  const items = query.data?.items ?? [];

  return (
    <MobileShell
      title="待办审批"
      identityType={identity?.type}
      onBack={() => void navigate("/", { replace: true })}
    >
      <main className="teacher-sub-page">
        {query.isLoading ? (
          <p className="teacher-sub-empty" role="status">
            <Spinner size="sm" /> 正在加载待办审批…
          </p>
        ) : query.isError ? (
          <div className="teacher-sub-empty" role="alert">
            <p>待办审批加载失败。</p>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void query.refetch()}
            >
              重试
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="teacher-sub-empty">当前没有待处理的审批申请。</p>
        ) : (
          items.map((item) => (
            <div key={item.id} className="teacher-sub-card">
              <div className="teacher-sub-card-top">
                <span className="teacher-sub-chip">
                  {TODO_TYPE_LABELS[item.type]}
                </span>
                <span
                  className={
                    item.status === "pending"
                      ? "teacher-sub-status"
                      : "teacher-sub-status teacher-sub-status--done"
                  }
                >
                  {item.status === "pending" ? "待审批" : "已处理"}
                </span>
              </div>
              <p className="teacher-sub-title">{item.title}</p>
              <p className="teacher-sub-desc">
                编号：{item.no} · 发起时间{" "}
                {formatShanghaiDateTime(item.createdAt)}
              </p>
              {item.status === "pending" && item.allowedActions.length > 0 ? (
                <div className="teacher-sub-actions">
                  {item.allowedActions.includes("reject") ? (
                    <Button
                      variant="ghost"
                      className="teacher-sub-btn teacher-sub-btn--secondary"
                      isDisabled={reject.isPending}
                      onPress={() =>
                        void reject
                          .mutateAsync({
                            id: item.id,
                            version: item.version,
                            comment: "移动端教师驳回",
                          })
                          .then(() =>
                            useApiEvents
                              .getState()
                              .notifySuccess("已驳回该申请", "处理成功"),
                          )
                      }
                    >
                      驳回
                    </Button>
                  ) : null}
                  {item.allowedActions.includes("approve") ? (
                    <Button
                      variant="ghost"
                      className="teacher-sub-btn teacher-sub-btn--primary"
                      isDisabled={approve.isPending}
                      onPress={() =>
                        void approve
                          .mutateAsync({ id: item.id, version: item.version })
                          .then(() =>
                            useApiEvents
                              .getState()
                              .notifySuccess("已同意该申请", "处理成功"),
                          )
                      }
                    >
                      同意
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))
        )}
      </main>
    </MobileShell>
  );
}

/** 班级学情预警二级子页（1:1 还原设计稿方案 B，基于真实未完成运动任务汇总）。 */
export function TeacherAlertsPage() {
  const navigate = useNavigate();
  const identity = useSession((s) => s.currentIdentity);
  const tasksQuery = useMySportTasks();

  const items = (tasksQuery.data?.items ?? [])
    .map((task) => {
      const expected = task.deliveries.reduce((s, d) => s + d.expectedCount, 0);
      const completed = task.deliveries.reduce(
        (s, d) => s + d.completedCount,
        0,
      );
      const missing = Math.max(0, expected - completed);
      return { task, expected, completed, missing };
    })
    .filter((x) => x.missing > 0);

  return (
    <MobileShell
      title="作业未交预警"
      identityType={identity?.type}
      onBack={() => void navigate("/", { replace: true })}
    >
      <main className="teacher-sub-page">
        <div className="teacher-sub-banner">
          根据跳绳作业打卡进度自动识别需重点跟进的班级任务。
        </div>
        {tasksQuery.isLoading ? (
          <p className="teacher-sub-empty" role="status">
            <Spinner size="sm" /> 正在分析学情数据…
          </p>
        ) : items.length === 0 ? (
          <p className="teacher-sub-empty">
            近期全部跳绳作业均已完成，暂无未交预警。
          </p>
        ) : (
          items.map(({ task, expected, completed, missing }) => {
            const classNames = task.deliveries
              .map((d) => d.className)
              .join("、");
            return (
              <div key={task.id} className="teacher-sub-card">
                <div className="teacher-sub-card-top">
                  <p className="teacher-sub-title">
                    {task.label || task.sportItemName}
                  </p>
                  <span className="teacher-sub-chip teacher-sub-chip--rose">
                    {missing} 人未交
                  </span>
                </div>
                <p className="teacher-sub-desc">
                  {classNames} · 已完成 {completed}/{expected} 人 · 截止{" "}
                  {formatShanghaiDateTime(task.deadline)}
                </p>
                <div className="teacher-sub-actions">
                  <Button
                    variant="ghost"
                    className="teacher-sub-btn teacher-sub-btn--primary"
                    onPress={() =>
                      void navigate(
                        `/classes?tab=homework&taskId=${encodeURIComponent(task.id)}`,
                      )
                    }
                  >
                    查看明细
                  </Button>
                  <Button
                    variant="ghost"
                    className="teacher-sub-btn teacher-sub-btn--secondary"
                    onPress={() =>
                      useApiEvents
                        .getState()
                        .notifySuccess(
                          "「一键提醒未交家长」正在开发中，敬请期待",
                          "敬请期待",
                        )
                    }
                  >
                    提醒家长
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </main>
    </MobileShell>
  );
}
