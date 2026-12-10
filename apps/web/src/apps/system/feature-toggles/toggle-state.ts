import type { FeatureToggle } from "@smart-sport/contracts";

export const scopeLabel: Record<FeatureToggle["scope"], string> = {
  global: "全局",
  school: "学校",
  org: "组织",
};

export function targetLabel(row: FeatureToggle) {
  return row.scope === "global" ? "全平台" : (row.targetId ?? "—");
}
