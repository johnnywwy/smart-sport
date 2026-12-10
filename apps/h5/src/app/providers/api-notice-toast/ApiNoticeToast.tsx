import { Button } from "@heroui/react";
import { useApiEvents } from "../../../shared/stores/api-events";
import "./ApiNoticeToast.css";

// 与后台同一口径的统一提示：页面右上角，两秒后自动消失，关闭按钮带圆圈。
export function ApiNoticeToast() {
  const notice = useApiEvents((s) => s.notice);
  const dismiss = useApiEvents((s) => s.dismiss);
  if (!notice) return null;
  return (
    <div
      className={`api-notice-toast api-notice-toast--${notice.kind}`}
      role="status"
    >
      <div className="api-notice-toast__body">
        <p className="api-notice-toast__title">{notice.title}</p>
        <p className="api-notice-toast__message">{notice.message}</p>
      </div>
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
