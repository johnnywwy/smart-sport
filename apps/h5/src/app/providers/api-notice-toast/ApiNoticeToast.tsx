import { Button } from "@heroui/react";
import { useApiEvents } from "../../../shared/stores/api-events";
import "./ApiNoticeToast.css";

/** 移动端顶部居中悬浮胶囊提示：紧凑不遮挡操作区，2 秒自动消失。 */
export function ApiNoticeToast() {
  const notice = useApiEvents((s) => s.notice);
  const dismiss = useApiEvents((s) => s.dismiss);
  if (!notice) return null;
  const text = notice.message || notice.title;
  return (
    <div
      className={`api-notice-toast api-notice-toast--${notice.kind}`}
      role="status"
    >
      <span className="api-notice-toast__dot" aria-hidden="true" />
      <span className="api-notice-toast__text">{text}</span>
      <Button
        size="sm"
        variant="ghost"
        isIconOnly
        aria-label="关闭提示"
        className="api-notice-toast__close"
        onPress={dismiss}
      >
        ×
      </Button>
    </div>
  );
}
