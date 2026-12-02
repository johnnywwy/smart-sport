import { Button } from "@heroui/react";
import {
  type RolloverCheckItem,
  rolloverCheckLevelLabel,
} from "../../rollover-state";
import "./RolloverChecks.css";

export function RolloverChecks({
  items,
  onNavigate,
}: {
  items: readonly RolloverCheckItem[];
  onNavigate: (to: string) => void;
}) {
  return (
    <div className="rollover-checks">
      <ul className="rollover-checks-list">
        {items.map((item) => {
          const action = item.action;
          return (
            <li
              key={item.key}
              className={`rollover-check rollover-check-${item.level}`}
            >
              <div className="rollover-check-main">
                <span className="rollover-check-label">{item.label}</span>
                {item.detail && (
                  <span className="rollover-check-detail">{item.detail}</span>
                )}
              </div>
              <span className={`rollover-check-badge badge-${item.level}`}>
                {rolloverCheckLevelLabel(item.level)}
              </span>
              {action && (
                <Button
                  variant="ghost"
                  className="rollover-check-action"
                  onPress={() => onNavigate(action.to)}
                >
                  {action.label}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="rollover-checks-note">
        标为“建议先处理”的不会拦住升级：没分班的学生升级后仍然是未分班，
        转学申请会带到新学年继续办。
      </p>
    </div>
  );
}
