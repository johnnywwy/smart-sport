import { Button } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import {
  recentTodosOptions,
  todoHref,
  todoTypeLabel,
} from "../../../../shared/hooks/todos/todo-requests";
import { PortalEmptyState } from "../portal-empty-state/PortalEmptyState";
import { PortalPanel } from "../portal-panel/PortalPanel";
import "./RecentTodos.css";

/** 最近 5 条待处理待办：真实接口、失败重试、仅跳真实页面。 */
export function RecentTodos({ identityId }: { identityId: string }) {
  const navigate = useNavigate();
  const query = useQuery(recentTodosOptions({ identityId }));
  if (query.isPending) {
    return (
      <PortalPanel title="待办" hint="最近 5 条">
        <div className="recent-todos-state">待办加载中…</div>
      </PortalPanel>
    );
  }
  if (query.isError) {
    return (
      <PortalPanel title="待办" hint="最近 5 条">
        <div className="recent-todos-state">
          <span>待办加载失败</span>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void query.refetch()}
          >
            重试
          </Button>
        </div>
      </PortalPanel>
    );
  }
  const items = query.data.items;
  if (!items.length) {
    return (
      <PortalPanel title="待办" hint="最近 5 条">
        <PortalEmptyState
          symbol="✓"
          title="暂无待办"
          description="需要你处理的事项会出现在这里。"
        />
      </PortalPanel>
    );
  }
  return (
    <PortalPanel title="待办" hint={`共 ${query.data.pendingCount} 条待处理`}>
      <ul className="recent-todos-list">
        {items.map((todo) => {
          const href = todoHref(todo.type);
          const time = new Date(todo.createdAt).toLocaleString("zh-CN", {
            hour12: false,
          });
          return (
            <li key={todo.id} className="recent-todos-item">
              <div className="recent-todos-main">
                <span className="recent-todos-type">
                  {todoTypeLabel(todo.type)}
                </span>
                <span className="recent-todos-title">{todo.title}</span>
                <span className="recent-todos-meta">
                  {todo.no} · {time}
                </span>
              </div>
              {href ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => navigate(href)}
                >
                  去处理
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </PortalPanel>
  );
}
