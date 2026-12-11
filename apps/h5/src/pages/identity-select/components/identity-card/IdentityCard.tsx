import { Button } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import "./IdentityCard.css";

/** 身份标签配色（spec 17 §6）：教师青、学生蓝、家长粉，只用在身份卡片与我的页。 */
export function identityToneClass(type: IdentitySummary["type"]): string {
  if (type === "teacher")
    return "identity-card-badge identity-card-badge--teacher";
  if (type === "student")
    return "identity-card-badge identity-card-badge--student";
  if (type === "parent")
    return "identity-card-badge identity-card-badge--parent";
  return "identity-card-badge";
}

/** 选身份卡片（T-212）：学校名 + 身份类型，整卡可点。 */
export function IdentityCard({
  identity,
  onSelect,
  busy,
}: {
  identity: IdentitySummary;
  onSelect: (identity: IdentitySummary) => void;
  busy: boolean;
}) {
  return (
    <Button
      variant="outline"
      className="identity-card"
      isDisabled={busy || !identity.available}
      onPress={() => onSelect(identity)}
    >
      <span className="identity-card-main">
        <span className="identity-card-org">{identity.orgName}</span>
        <span className="identity-card-sub">
          {[identity.departmentName, identity.title, identity.unavailableReason]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <span className={identityToneClass(identity.type)}>
        {identity.typeName}
      </span>
    </Button>
  );
}
