import { Button } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import { useState } from "react";
import "../../../../shared/components/identity-sheet/IdentitySheet.css";
import "./ChildSwitcher.css";

const RELATION_NAMES: Record<GuardianChild["relation"], string> = {
  father: "父亲",
  mother: "母亲",
  other: "其他",
};

/**
 * 家长顶部孩子切换白卡 + 底部抽屉（1:1 还原设计稿方案 B）：
 * 顶部单张白卡展示当前选中孩子与琥珀色「切换 ▾」胶囊，点击展开底部抽屉切换孩子或绑定新孩子。
 */
export function ChildSwitcher({
  items,
  selectedId,
  onSelect,
  onAddChild,
}: {
  items: readonly GuardianChild[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddChild?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const active = items.find((c) => c.studentIndexId === selectedId) ?? items[0];
  if (!active) return null;

  return (
    <div className="child-switcher">
      <Button
        variant="ghost"
        className="child-switcher-card"
        onPress={() => setOpen(true)}
      >
        <div className="child-switcher-left">
          <span className="child-switcher-avatar" aria-hidden="true">
            {active.studentName.slice(-1)}
          </span>
          <div className="child-switcher-info">
            <span className="child-switcher-name">
              {active.studentName} · {RELATION_NAMES[active.relation]}
            </span>
            <span className="child-switcher-meta">
              {active.schoolName} · 点击切换孩子
            </span>
          </div>
        </div>
        <span className="child-switcher-chip">切换 ▾</span>
      </Button>

      {open ? (
        <div
          className="h5-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="切换查看的孩子"
        >
          <Button
            variant="ghost"
            aria-label="关闭切换孩子弹窗"
            className="h5-sheet-scrim"
            onPress={() => setOpen(false)}
          />
          <div className="h5-sheet-panel">
            <div className="h5-sheet-handle" aria-hidden="true" />
            <div className="h5-sheet-head">
              <div>
                <h3>切换查看的孩子</h3>
                <p>跨校孩子会自动切换对应的家长身份</p>
              </div>
              <Button
                variant="ghost"
                className="h5-sheet-done"
                onPress={() => setOpen(false)}
              >
                关闭
              </Button>
            </div>
            <div className="h5-sheet-options">
              {items.map((child) => {
                const isCurrent =
                  child.studentIndexId === active.studentIndexId;
                return (
                  <Button
                    key={child.studentIndexId}
                    variant="ghost"
                    className={
                      isCurrent
                        ? "h5-sheet-option h5-sheet-option--pink"
                        : "h5-sheet-option"
                    }
                    onPress={() => {
                      onSelect(child.studentIndexId);
                      setOpen(false);
                    }}
                  >
                    <div className="h5-sheet-option-text">
                      <strong>
                        {child.studentName}（{child.schoolName}）
                      </strong>
                      <span>
                        {RELATION_NAMES[child.relation]}
                        {child.status !== "studying" ? " · 只读" : ""}
                      </span>
                    </div>
                    <span
                      className={
                        isCurrent
                          ? "h5-sheet-option-state h5-sheet-option-state--pink"
                          : "h5-sheet-option-state"
                      }
                    >
                      {isCurrent ? "当前" : "切换 →"}
                    </span>
                  </Button>
                );
              })}
            </div>
            {onAddChild ? (
              <Button
                variant="ghost"
                className="child-switcher-add-btn"
                onPress={() => {
                  setOpen(false);
                  onAddChild();
                }}
              >
                + 绑定新孩子
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
