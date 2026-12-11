import { Label, Radio, RadioGroup } from "@heroui/react";
import type { RolloverAssignment } from "@smart-sport/contracts";
import { rolloverAssignmentOptions } from "../../rollover-state";
import "./RolloverAssignments.css";

export function RolloverAssignments({
  value,
  onChange,
}: {
  value: RolloverAssignment;
  onChange: (value: RolloverAssignment) => void;
}) {
  return (
    <div className="rollover-assignments">
      <span className="rollover-assignments-title">新学年的任课安排</span>
      <RadioGroup
        className="rollover-assignments-options"
        aria-label="新学年的任课安排"
        value={value}
        onChange={(next) => onChange(next as RolloverAssignment)}
      >
        {rolloverAssignmentOptions.map((option) => (
          <Radio key={option.value} value={option.value}>
            <Radio.Content>
              <Radio.Control>
                <Radio.Indicator />
              </Radio.Control>
              <Label>
                <span className="rollover-choice-title">{option.label}</span>
                <span className="rollover-choice-description">
                  {option.description}
                </span>
              </Label>
            </Radio.Content>
          </Radio>
        ))}
      </RadioGroup>
      <p className="rollover-assignments-note">
        教师的数据范围跟着任课安排更新：只看任教班级的教师，看到的是新学年的班。
      </p>
    </div>
  );
}
