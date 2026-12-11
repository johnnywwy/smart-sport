import { Button } from "@heroui/react";
import type { ReactNode } from "react";
import "./Cell.css";

/**
 * 移动端信息行（T-211）：左标题、右值、可选箭头。
 * 传 onPress 时整行是 HeroUI Button（可点区不小于 44px），
 * 未传时为只读展示行。禁用态仍保持行高，避免列表跳动。
 */
export function Cell({
  title,
  value,
  description,
  onPress,
  isDisabled,
}: {
  title: string;
  value?: ReactNode;
  description?: string | undefined;
  onPress?: () => void;
  isDisabled?: boolean;
}) {
  const body = (
    <>
      <span className="h5-cell-main">
        <span className="h5-cell-title">{title}</span>
        {description ? (
          <span className="h5-cell-description">{description}</span>
        ) : null}
      </span>
      {value !== undefined ? (
        <span className="h5-cell-value">{value}</span>
      ) : null}
      {onPress ? (
        <span className="h5-cell-arrow" aria-hidden="true">
          ›
        </span>
      ) : null}
    </>
  );
  if (!onPress) {
    return <div className="h5-cell h5-cell--static">{body}</div>;
  }
  return (
    <Button
      variant="ghost"
      className="h5-cell"
      isDisabled={isDisabled ?? false}
      onPress={onPress}
    >
      {body}
    </Button>
  );
}

/** 单元格分组：圆角卡片容器，组内行以分隔线区分（T-211）。 */
export function CellGroup({ children }: { children: ReactNode }) {
  return <div className="h5-cell-group">{children}</div>;
}
