import { Button, Spinner } from "@heroui/react";
import type { ReactNode } from "react";
import "./RolloverStatus.css";

export function RolloverStatus({
  loading,
  message,
  detail,
  action,
  onRetry,
}: {
  loading?: boolean;
  message: string;
  detail?: ReactNode;
  action?: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div
      className="rollover-status"
      role={loading ? "status" : "alert"}
      aria-live="polite"
    >
      {loading && <Spinner size="sm" />}
      <p className="rollover-status-message">{message}</p>
      {detail && <div className="rollover-status-detail">{detail}</div>}
      {(onRetry || action) && (
        <div className="rollover-status-actions">
          {action}
          {onRetry && (
            <Button variant="secondary" onPress={onRetry}>
              重试
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
