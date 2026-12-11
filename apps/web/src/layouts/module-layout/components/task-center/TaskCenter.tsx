import { Button, Modal, Spinner, Table } from "@heroui/react";
import type { Task } from "@smart-sport/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  cancelTask,
  loadTaskFileUrl,
  taskListOptions,
} from "../../../../shared/hooks/tasks/task-requests";
import "./TaskCenter.css";

const pageSize = 10;

const typeLabels: Record<Task["type"], string> = {
  import: "导入",
  export: "导出",
  provision: "学校开通",
  rollover: "学年切换",
  tenant_export: "学校库导出",
};

const statusLabels: Record<Task["status"], string> = {
  queued: "排队中",
  running: "执行中",
  succeeded: "已完成",
  partial: "部分成功",
  failed: "失败",
  cancelled: "已取消",
};

function summaryText(task: Task) {
  const parts: string[] = [];
  if (task.summary.total !== undefined)
    parts.push(`总数 ${task.summary.total}`);
  if (task.summary.succeeded !== undefined)
    parts.push(`成功 ${task.summary.succeeded}`);
  if (task.summary.failed !== undefined)
    parts.push(`失败 ${task.summary.failed}`);
  if (task.summary.skipped !== undefined)
    parts.push(`跳过 ${task.summary.skipped}`);
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function timeText(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
  });
}

/** 顶栏任务中心：显示进行中任务数，按身份查看任务、取消排队任务并下载结果文件。 */
export function TaskCenter({ identityId }: { identityId: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const query = useQuery(
    taskListOptions({ identityId, page, pageSize, status: undefined }),
  );
  const data = query.data;
  const lastPage = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  const refresh = async () => {
    await query.refetch();
  };
  const download = async (task: Task) => {
    if (!task.resultFileId) return;
    setBusy(true);
    try {
      const file = await loadTaskFileUrl(task.schoolId, task.resultFileId);
      window.location.assign(file.url);
    } finally {
      setBusy(false);
    }
  };
  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await cancelTask(cancelTarget.id, cancelTarget.version);
      setCancelTarget(null);
      await client.invalidateQueries({ queryKey: [identityId, "tasks"] });
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        isIconOnly
        variant="tertiary"
        aria-label={
          data && data.activeCount > 0
            ? `任务中心，有 ${data.activeCount} 个进行中任务`
            : "任务中心"
        }
        className="task-center-trigger"
        onPress={() => setOpen(true)}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
        {data && data.activeCount > 0 && (
          <span className="task-center-badge">{data.activeCount}</span>
        )}
      </Button>
      <Modal
        isOpen={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container size="lg" placement="center" scroll="inside">
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Heading>任务中心</Modal.Heading>
                <Modal.CloseTrigger />
              </Modal.Header>
              <Modal.Body>
                <div className="task-center-body">
                  {query.isPending ? (
                    <div className="task-center-empty">
                      <Spinner size="sm" /> 正在加载任务…
                    </div>
                  ) : query.isError ? (
                    <div className="task-center-empty" role="alert">
                      任务加载失败。
                      <Button
                        variant="secondary"
                        onPress={() => void refresh()}
                      >
                        重试
                      </Button>
                    </div>
                  ) : !data || data.items.length === 0 ? (
                    <div className="task-center-empty">暂无任务记录。</div>
                  ) : (
                    <>
                      <Table>
                        <Table.ScrollContainer>
                          <Table.Content
                            aria-label="任务列表"
                            selectionMode="none"
                          >
                            <Table.Header>
                              <Table.Column id="type" isRowHeader>
                                类型
                              </Table.Column>
                              <Table.Column id="status">状态</Table.Column>
                              <Table.Column id="summary">统计</Table.Column>
                              <Table.Column id="created">创建时间</Table.Column>
                              <Table.Column id="actions">操作</Table.Column>
                            </Table.Header>
                            <Table.Body items={data.items}>
                              {(task) => (
                                <Table.Row id={task.id}>
                                  <Table.Cell>
                                    {typeLabels[task.type]}
                                  </Table.Cell>
                                  <Table.Cell>
                                    {statusLabels[task.status]}
                                    {task.status === "running" &&
                                      task.cancelRequestedAt &&
                                      "（取消中）"}
                                  </Table.Cell>
                                  <Table.Cell>
                                    <span className="task-center-meta">
                                      {summaryText(task)}
                                    </span>
                                  </Table.Cell>
                                  <Table.Cell>
                                    {timeText(task.createdAt)}
                                  </Table.Cell>
                                  <Table.Cell>
                                    <div className="task-center-actions">
                                      {task.resultFileId && (
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          isDisabled={busy}
                                          onPress={() => void download(task)}
                                        >
                                          下载
                                        </Button>
                                      )}
                                      {task.allowedActions.includes(
                                        "cancel",
                                      ) && (
                                        <Button
                                          size="sm"
                                          variant="danger-soft"
                                          isDisabled={busy}
                                          onPress={() => setCancelTarget(task)}
                                        >
                                          取消
                                        </Button>
                                      )}
                                    </div>
                                  </Table.Cell>
                                </Table.Row>
                              )}
                            </Table.Body>
                          </Table.Content>
                        </Table.ScrollContainer>
                      </Table>
                      <div className="task-center-pager">
                        <span>
                          共 {data.total} 条，进行中 {data.activeCount} 条
                        </span>
                        <span className="task-center-actions">
                          <Button
                            size="sm"
                            variant="secondary"
                            isDisabled={page <= 1}
                            onPress={() => setPage((current) => current - 1)}
                          >
                            上一页
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            isDisabled={page >= lastPage}
                            onPress={() => setPage((current) => current + 1)}
                          >
                            下一页
                          </Button>
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </Modal.Body>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
      <Modal
        isOpen={cancelTarget !== null}
        onOpenChange={(next) => {
          if (!busy && !next) setCancelTarget(null);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container size="sm" placement="center">
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Heading>确认取消任务？</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                排队中的任务会立即取消；执行中的任务会先申请取消，由执行程序在安全节点确认后停止，已提交的数据不会回滚。
              </Modal.Body>
              <Modal.Footer>
                <Button
                  variant="secondary"
                  isDisabled={busy}
                  onPress={() => setCancelTarget(null)}
                >
                  返回
                </Button>
                <Button
                  variant="danger"
                  isDisabled={busy}
                  onPress={() => void confirmCancel()}
                >
                  {busy ? "正在取消…" : "确认取消"}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
