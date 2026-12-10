import { Button } from "@heroui/react";
import type { ReactNode } from "react";
import "./TabBar.css";

export type TabBarItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  /** 数量角标（消息未读等）；0 或未传不渲染。 */
  badge?: number;
};

/**
 * 移动端底部标签栏（T-211）：固定在底部并预留安全区，
 * 每项可点区不小于 44px；选中项由路由当前路径决定，调用方传 activeId。
 * 交互全部走 HeroUI Button，不使用原生按钮。
 */
export function TabBar({
  items,
  activeId,
  onSelect,
}: {
  items: readonly TabBarItem[];
  activeId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav className="h5-tab-bar" aria-label="底部导航">
      {items.map((item) => (
        <Button
          key={item.id}
          variant="ghost"
          className={
            item.id === activeId
              ? "h5-tab-bar-item h5-tab-bar-item--active"
              : "h5-tab-bar-item"
          }
          {...(item.id === activeId ? { "aria-current": "page" as const } : {})}
          onPress={() => onSelect(item.id)}
        >
          <span className="h5-tab-bar-icon" aria-hidden="true">
            {item.icon}
          </span>
          <span className="h5-tab-bar-label">{item.label}</span>
          {item.badge !== undefined && item.badge > 0 ? (
            <span className="h5-tab-bar-badge">
              {item.badge > 99 ? "99+" : item.badge}
            </span>
          ) : null}
        </Button>
      ))}
    </nav>
  );
}
