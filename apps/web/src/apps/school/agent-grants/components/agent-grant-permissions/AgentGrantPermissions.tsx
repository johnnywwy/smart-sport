import { Checkbox, Label } from "@heroui/react";
import {
  agentGrantActionLabel,
  agentGrantPermissionGroups,
} from "../../agent-grant-state";
import "./AgentGrantPermissions.css";

/** 复选清单只列出可委派动作；分组与档位来自真实权限清单，不另造规则。 */
export function AgentGrantPermissions({
  value,
  disabled,
  onChange,
}: {
  value: readonly string[];
  disabled?: boolean;
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="agent-grant-permissions">
      {agentGrantPermissionGroups.map((group) => (
        <fieldset key={group.feature} className="agent-grant-permission-group">
          <legend className="agent-grant-permission-title">
            {group.label}
          </legend>
          <div className="agent-grant-permission-actions">
            {group.permissions.map((code) => (
              <Checkbox
                key={code}
                isSelected={value.includes(code)}
                isDisabled={Boolean(disabled)}
                onChange={(selected) =>
                  onChange(
                    selected
                      ? [...value, code]
                      : value.filter((item) => item !== code),
                  )
                }
              >
                <Checkbox.Content>
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <Label>
                    {agentGrantActionLabel(code.split(":")[2] ?? "")}
                  </Label>
                </Checkbox.Content>
              </Checkbox>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
