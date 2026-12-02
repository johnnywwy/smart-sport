import { Button, Modal, Spinner } from "@heroui/react";
import type { Notification } from "@smart-sport/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import {
  notificationListOptions,
  readAllNotifications,
  readNotification,
} from "../../../../shared/hooks/notifications/notification-requests";
import "./MessageCenter.css";

const pageSize = 10;

const categoryLabels: Record<Notification["category"], string> = {
  task: "任务",
  todo: "待办",
  subscription: "服务",
  system: "系统",
};

function timeText(value: string) {
  return new Date(value).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
  });
}

/** 顶栏消息中心：显示未读数，查看本人消息、标记已读并跳转业务链接。 */
export function MessageCenter({ identityId }: { identityId: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery(
    notificationListOptions({ identityId, page, pageSize }),
  );
  const data = query.data;
  const lastPage = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  const refresh = async () => {
    await client.invalidateQueries({
      queryKey: [identityId, "notifications"],
    });
    await query.refetch();
  };
  const openItem = async (item: Notification) => {
    if (busy) return;
    setBusy(true);
    try {
      if (!item.readAt) await readNotification(item.id);
      await refresh();
      if (item.link) {
        setOpen(false);
        navigate(item.link);
      }
    } finally {
      setBusy(false);
    }
  };
  const markAll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await readAllNotifications();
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
          data && data.unreadCount > 0
            ? `消息中心，有 ${data.unreadCount} 条未读`
            : "消息中心"
        }
        className="message-center-trigger"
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
          <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z" />
          <path d="M10.5 19a1.5 1.5 0 0 0 3 0" />
        </svg>
        {data && data.unreadCount > 0 && (
          <span className="message-center-badge">
            {data.unreadCount > 99 ? "99+" : data.unreadCount}
          </span>
        )}
      </Button>
      <Modal
        isOpen={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container size="md" placement="center" scroll="inside">
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Heading>消息中心</Modal.Heading>
                <Modal.CloseTrigger />
              </Modal.Header>
              <Modal.Body>
                <div className="message-center-body">
                  {query.isPending ? (
                    <div className="message-center-empty">
                      <Spinner size="sm" /> 正在加载消息…
                    </div>
                  ) : query.isError ? (
                    <div className="message-center-empty" role="alert">
                      消息加载失败。
                      <Button
                        variant="secondary"
                        onPress={() => void refresh()}
                      >
                        重试
                      </Button>
                    </div>
                  ) : !data || data.items.length === 0 ? (
                    <div className="message-center-empty">暂无消息。</div>
                  ) : (
                    <>
                      <ul className="message-center-list">
                        {data.items.map((item) => (
                          <li key={item.id}>
                            <Button
                              variant="secondary"
                              fullWidth
                              isDisabled={busy}
                              className={
                                item.readAt
                                  ? "message-center-item"
                                  : "message-center-item message-center-item-unread"
                              }
                              onPress={() => void openItem(item)}
                            >
                              <span className="message-center-item-head">
                                <span className="message-center-item-title">
                                  {item.title}
                                </span>
                                <span className="message-center-item-tag">
                                  {categoryLabels[item.category]}
                                </span>
                              </span>
                              <span className="message-center-item-text">
                                {item.content}
                              </span>
                              <span className="message-center-item-time">
                                {timeText(item.createdAt)}
                              </span>
                            </Button>
                          </li>
                        ))}
                      </ul>
                      <div className="message-center-pager">
                        <span>
                          共 {data.total} 条，未读 {data.unreadCount} 条
                        </span>
                        <span className="message-center-pager-actions">
                          <Button
                            size="sm"
                            variant="secondary"
                            isDisabled={busy || data.unreadCount === 0}
                            onPress={() => void markAll()}
                          >
                            全部已读
                          </Button>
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
    </>
  );
}
