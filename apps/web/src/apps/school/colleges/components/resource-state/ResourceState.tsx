import { Button, Spinner } from "@heroui/react";
import "./ResourceState.css";
export function ResourceState({
  loading,
  message,
  onRetry,
  compact,
}: {
  loading?: boolean;
  compact?: boolean;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className={`college-resource-state${compact ? " college-resource-compact" : ""}`}
      role={loading ? "status" : "alert"}
    >
      {loading && <Spinner size="sm" />}
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" onPress={onRetry}>
          重试
        </Button>
      )}
    </div>
  );
}
