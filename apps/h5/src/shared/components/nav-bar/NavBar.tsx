import { Button } from "@heroui/react";
import type { ReactNode } from "react";
import "./NavBar.css";

/**
 * 移动端顶部导航栏（T-211）：返回、标题、右侧操作三栏布局，
 * 左右区域等宽保证标题居中；预留状态栏安全区高度。
 * 返回按钮走 HeroUI Button，调用方未传 onBack 时不渲染返回区。
 */
export function NavBar({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <header className="h5-nav-bar">
      <div className="h5-nav-bar-side">
        {onBack ? (
          <Button
            variant="ghost"
            isIconOnly
            aria-label="返回"
            className="h5-nav-bar-back"
            onPress={onBack}
          >
            ‹
          </Button>
        ) : null}
      </div>
      <h1 className="h5-nav-bar-title">{title}</h1>
      <div className="h5-nav-bar-side h5-nav-bar-side--right">{right}</div>
    </header>
  );
}
