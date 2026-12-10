import { Button } from "@heroui/react";
import type { Notification } from "@smart-sport/contracts";
import "./MessageItem.css";

const CATEGORY_NAMES: Record<Notification["category"], string> = {
  task: "任务",
  todo: "待办",
  subscription: "服务",
  system: "系统",
};

/** 消息行（T-212）：未读圆点、分类、标题与时间；点开标记已读并展开正文。 */
export function MessageItem({
  item,
  expanded,
  onOpen,
}: {
  item: Notification;
  expanded: boolean;
  onOpen: (item: Notification) => void;
}) {
  const unread = item.readAt === null;
  return (
    <div className="message-item">
      <Button
        variant="ghost"
        className="message-item-toggle"
        onPress={() => onOpen(item)}
      >
        <span className="message-item-dot" aria-hidden="true">
          {unread ? "●" : ""}
        </span>
        <span className="message-item-main">
          <span className="message-item-title">{item.title}</span>
          <span className="message-item-meta">
            {CATEGORY_NAMES[item.category]} ·{" "}
            {item.createdAt.slice(0, 16).replace("T", " ")}
          </span>
        </span>
      </Button>
      {expanded ? <p className="message-item-body">{item.content}</p> : null}
    </div>
  );
}
