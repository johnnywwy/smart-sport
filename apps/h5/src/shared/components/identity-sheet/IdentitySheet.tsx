import { Button } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import "./IdentitySheet.css";

/**
 * 1:1 还原设计稿「切换当前身份」底部弹出抽屉：
 * 拖拽短条 + 标题/副标题/完成 + 卡片式身份列表（彩色圆点、当前使用/切换→）+ 电脑端后台提示。
 */
export function IdentitySheet({
  isOpen,
  currentId,
  items,
  onSelect,
  onClose,
}: {
  isOpen: boolean;
  currentId: string | undefined;
  items: readonly IdentitySummary[];
  onSelect: (identityId: string) => void;
  onClose: () => void;
}) {
  if (!isOpen) return null;
  const available = items.filter((i) => i.available);

  return (
    <div
      className="h5-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="切换当前身份"
    >
      <Button
        variant="ghost"
        aria-label="关闭切换身份弹窗"
        className="h5-sheet-scrim"
        onPress={onClose}
      />
      <div className="h5-sheet-panel">
        <div className="h5-sheet-handle" aria-hidden="true" />
        <div className="h5-sheet-head">
          <div>
            <h3>切换当前身份</h3>
            <p>切换后重签身份令牌并清空页面缓存</p>
          </div>
          <Button variant="ghost" className="h5-sheet-done" onPress={onClose}>
            完成
          </Button>
        </div>
        <div className="h5-sheet-options">
          {available.map((item) => {
            const isCurrent = item.id === currentId;
            const dotClass =
              item.type === "student"
                ? "h5-sheet-dot h5-sheet-dot--student"
                : item.type === "parent"
                  ? "h5-sheet-dot h5-sheet-dot--parent"
                  : "h5-sheet-dot";
            return (
              <Button
                key={item.id}
                variant="ghost"
                className={
                  isCurrent
                    ? "h5-sheet-option h5-sheet-option--current"
                    : "h5-sheet-option"
                }
                onPress={() => {
                  if (isCurrent) onClose();
                  else onSelect(item.id);
                }}
              >
                <div className="h5-sheet-option-left">
                  <span className={dotClass} aria-hidden="true" />
                  <div className="h5-sheet-option-text">
                    <strong>
                      {item.typeName}（{item.orgName}）
                    </strong>
                    <span>
                      {[item.departmentName, item.title]
                        .filter(Boolean)
                        .join(" · ") || "移动端校园身份"}
                    </span>
                  </div>
                </div>
                <span className="h5-sheet-option-state">
                  {isCurrent ? "当前使用" : "切换 →"}
                </span>
              </Button>
            );
          })}
        </div>
        <p className="h5-sheet-footer-note">
          学校管理员 / 教育局 / 代理商身份请使用电脑端后台登录。
        </p>
      </div>
    </div>
  );
}
