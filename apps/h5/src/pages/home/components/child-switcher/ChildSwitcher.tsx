import { Button } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import "./ChildSwitcher.css";

const RELATION_NAMES: Record<GuardianChild["relation"], string> = {
  father: "父亲",
  mother: "母亲",
  other: "其他",
};

/** 首页顶部切换孩子（1:1 还原设计稿方案 B）：白卡左粉圆头像 + 右琥珀色状态胶囊。 */
export function ChildSwitcher({
  items,
  selectedId,
  onSelect,
}: {
  items: readonly GuardianChild[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="child-switcher" role="tablist" aria-label="切换孩子">
      {items.map((child) => {
        const active = child.studentIndexId === selectedId;
        return (
          <Button
            key={child.studentIndexId}
            variant="ghost"
            aria-pressed={active}
            className={
              active
                ? "child-switcher-card child-switcher-card--active"
                : "child-switcher-card"
            }
            onPress={() => onSelect(child.studentIndexId)}
          >
            <div className="child-switcher-left">
              <span className="child-switcher-avatar" aria-hidden="true">
                {child.studentName.slice(-1)}
              </span>
              <div className="child-switcher-info">
                <span className="child-switcher-name">
                  {child.studentName} · {RELATION_NAMES[child.relation]}
                </span>
                <span className="child-switcher-meta">
                  {child.schoolName}
                  {child.status !== "studying" ? " · 只读" : ""}
                </span>
              </div>
            </div>
            <span className="child-switcher-chip">
              {active ? "当前" : "切换"}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
