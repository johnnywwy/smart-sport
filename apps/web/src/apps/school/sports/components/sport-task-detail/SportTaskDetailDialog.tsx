import { Button, Modal, Spinner } from "@heroui/react";
import type { SportTaskDetail } from "@smart-sport/contracts";
import { formatShanghaiDateTime } from "../../sport-state";
import "./SportTaskDetailDialog.css";

/**
 * 运动任务进度详情（后台）：各班完成人数与学生明细，与学生端累计口径一致。
 */
export function SportTaskDetailDialog({
  title,
  detail,
  loading,
  error,
  onClose,
  onRetry,
}: {
  title: string;
  detail?: SportTaskDetail;
  loading: boolean;
  error: boolean;
  onClose: () => void;
  onRetry: () => void;
}) {
  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Modal.Backdrop>
        <Modal.Container size="lg" placement="center" scroll="inside">
          <Modal.Dialog className="sport-task-detail-dialog">
            <Modal.Header>
              <Modal.Heading>{title}</Modal.Heading>
              <Modal.CloseTrigger />
            </Modal.Header>
            <Modal.Body className="sport-task-detail-body">
              {loading ? (
                <p className="sport-task-detail-state" role="status">
                  <Spinner size="sm" /> 正在加载任务进度…
                </p>
              ) : error || !detail ? (
                <div className="sport-task-detail-state" role="alert">
                  <span>任务进度加载失败，可能已删除或当前无权查看。</span>
                  <Button variant="secondary" size="sm" onPress={onRetry}>
                    重试
                  </Button>
                </div>
              ) : (
                <>
                  <dl className="sport-task-detail-summary">
                    <div>
                      <dt>项目</dt>
                      <dd>
                        {detail.sportItemName} · {detail.requirementValue}
                        {detail.requirementType === "duration" ? "秒" : "次"}
                      </dd>
                    </div>
                    <div>
                      <dt>截止</dt>
                      <dd>{formatShanghaiDateTime(detail.deadline)}</dd>
                    </div>
                    <div>
                      <dt>状态</dt>
                      <dd>
                        {detail.status === "active" ? "进行中" : "已关闭"}
                      </dd>
                    </div>
                  </dl>
                  <h3 className="sport-task-detail-heading">班级进度</h3>
                  <ul className="sport-task-detail-list">
                    {detail.deliveries.map((d) => (
                      <li key={d.id}>
                        <span>{d.className}</span>
                        <span>
                          已完成 {d.completedCount}/{d.expectedCount} 人 · 已交{" "}
                          {d.submittedCount} 人
                        </span>
                      </li>
                    ))}
                  </ul>
                  <h3 className="sport-task-detail-heading">学生明细</h3>
                  {detail.students.length === 0 ? (
                    <p className="sport-task-detail-state">暂无学生名单。</p>
                  ) : (
                    <ul className="sport-task-detail-list">
                      {detail.students.map((s) => (
                        <li key={`${s.deliveryId}-${s.studentId}`}>
                          <span>
                            {s.name}（{s.studentNo}）· {s.className}
                          </span>
                          <span>
                            {s.completed ? "已完成" : "未完成"} · 已交{" "}
                            {s.submittedValue}
                            {detail.requirementType === "duration"
                              ? "秒"
                              : "次"}
                            {s.lastSubmittedAt
                              ? ` · ${formatShanghaiDateTime(s.lastSubmittedAt)}`
                              : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </Modal.Body>
            <Modal.Footer>
              <Button variant="secondary" onPress={onClose}>
                关闭
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
