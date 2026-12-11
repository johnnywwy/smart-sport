import { Button } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import "./ChildSwitcher.css";

const RELATION_NAMES: Record<GuardianChild["relation"], string> = {
  father: "父亲",
  mother: "母亲",
  other: "其他",
};

/** 首页顶部切换孩子（T-213）：横向卡片，点选切换，选中态加深。 */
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
            variant="outline"
            aria-pressed={active}
            className={
              active
                ? "child-switcher-card child-switcher-card--active"
                : "child-switcher-card"
            }
            onPress={() => onSelect(child.studentIndexId)}
          >
            <span className="child-switcher-name">{child.studentName}</span>
            <span className="child-switcher-meta">
              {child.schoolName} · {RELATION_NAMES[child.relation]}
              {child.status !== "studying" ? " · 只读" : ""}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
