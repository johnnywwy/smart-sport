import { Button } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import "./IdentityCard.css";

/** 选身份卡片（1:1 还原设计稿）：彩色首字头像 + 「类型 · 部门」+「学校 · 职称」+ 右侧「进入 →」，整卡可点。 */
export function IdentityCard({
  identity,
  onSelect,
  busy,
}: {
  identity: IdentitySummary;
  onSelect: (identity: IdentitySummary) => void;
  busy: boolean;
}) {
  const avatarClass =
    identity.type === "student"
      ? "identity-card-avatar identity-card-avatar--student"
      : identity.type === "parent"
        ? "identity-card-avatar identity-card-avatar--parent"
        : "identity-card-avatar";
  const labelLine = [
    identity.typeName,
    identity.departmentName || identity.title,
  ]
    .filter(Boolean)
    .join(" · ");
  const subLine = [
    identity.orgName,
    identity.title || identity.unavailableReason,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Button
      variant="outline"
      className="identity-card"
      isDisabled={busy || !identity.available}
      onPress={() => onSelect(identity)}
    >
      <span className={avatarClass} aria-hidden="true">
        {identity.orgName.slice(0, 1)}
      </span>
      <span className="identity-card-main">
        <span className="identity-card-org">{labelLine}</span>
        <span className="identity-card-sub">{subLine}</span>
      </span>
      <span className="identity-card-enter">进入 →</span>
    </Button>
  );
}

export function identityToneClass(type: IdentitySummary["type"]): string {
  if (type === "teacher")
    return "identity-card-badge identity-card-badge--teacher";
  if (type === "student")
    return "identity-card-badge identity-card-badge--student";
  if (type === "parent")
    return "identity-card-badge identity-card-badge--parent";
  return "identity-card-badge";
}
