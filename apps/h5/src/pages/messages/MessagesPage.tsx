import { Button, Spinner } from "@heroui/react";
import type { Notification } from "@smart-sport/contracts";
import { useState } from "react";
import { CellGroup } from "../../shared/components/cell/Cell";
import { InfiniteList } from "../../shared/components/infinite-list/InfiniteList";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import {
  useMarkNotificationRead,
  useNotificationsInfinite,
  useReadAllNotifications,
} from "../../shared/hooks/mobile/use-notifications";
import { useSession } from "../../shared/stores/session";
import { MessageItem } from "./components/message-item/MessageItem";
import "./MessagesPage.css";

/** 消息列表（T-212）：分页下拉刷新，未读圆点，点开展开并标记已读。 */
export function MessagesPage() {
  const identity = useSession((s) => s.currentIdentity);
  const query = useNotificationsInfinite();
  const markRead = useMarkNotificationRead();
  const readAll = useReadAllNotifications();
  const [detailId, setDetailId] = useState<string | null>(null);
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const unreadCount = query.data?.pages[0]?.unreadCount ?? 0;

  const open = (item: Notification) => {
    if (item.readAt === null) markRead.mutate(item.id);
    setDetailId(item.id);
  };

  const detailItem = items.find((item) => item.id === detailId) ?? null;

  if (detailItem) {
    return (
      <MobileShell
        title="消息详情"
        identityType={identity?.type}
        unread={unreadCount}
        onBack={() => setDetailId(null)}
      >
        <main className="messages-page">
          <section className="messages-detail-card" aria-label="消息详情">
            <h2 className="messages-detail-title">{detailItem.title}</h2>
            <p className="messages-detail-meta">
              {detailItem.createdAt.slice(0, 16).replace("T", " ")} · 已标为已读
            </p>
            <p className="messages-detail-body">{detailItem.content}</p>
            <Button
              variant="primary"
              className="messages-detail-btn"
              onPress={() => setDetailId(null)}
            >
              查看详情
            </Button>
          </section>
        </main>
      </MobileShell>
    );
  }

  return (
    <MobileShell
      title="消息"
      identityType={identity?.type}
      unread={unreadCount}
    >
      <PullRefresh
        onRefresh={async () => {
          await query.refetch();
        }}
      >
        <main className="messages-page">
          <div className="messages-toolbar">
            <span>
              共 {query.data?.pages[0]?.total ?? items.length} 条
              {unreadCount > 0 ? `，未读 ${unreadCount} 条` : ""}
            </span>
            <Button
              variant="ghost"
              size="sm"
              isDisabled={unreadCount === 0 || readAll.isPending}
              onPress={() => readAll.mutate()}
            >
              全部已读
            </Button>
          </div>
          {query.isLoading ? (
            <p className="messages-state" role="status">
              <Spinner size="sm" /> 正在加载消息…
            </p>
          ) : query.isError ? (
            <div className="messages-state" role="alert">
              <span>消息加载失败。</span>
              <Button
                variant="secondary"
                size="sm"
                onPress={() => void query.refetch()}
              >
                重试
              </Button>
            </div>
          ) : items.length === 0 ? (
            <p className="messages-state">暂无消息。</p>
          ) : (
            <>
              <CellGroup>
                {items.map((item) => (
                  <MessageItem
                    key={item.id}
                    item={item}
                    expanded={false}
                    onOpen={open}
                  />
                ))}
              </CellGroup>
              <InfiniteList
                hasNext={query.hasNextPage}
                isLoading={query.isFetchingNextPage}
                isError={query.isFetchNextPageError}
                onLoadMore={() => void query.fetchNextPage()}
                onRetry={() => void query.fetchNextPage()}
              />
            </>
          )}
        </main>
      </PullRefresh>
    </MobileShell>
  );
}
