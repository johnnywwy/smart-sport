import { Label, Radio, RadioGroup } from "@heroui/react";
import type { RolloverGraduation as RolloverGraduationValue } from "@smart-sport/contracts";
import {
  formatRolloverNumber,
  rolloverGraduationOptions,
} from "../../rollover-state";
import "./RolloverGraduation.css";

export function RolloverGraduation({
  value,
  graduating,
  onChange,
}: {
  value: RolloverGraduationValue;
  graduating: number;
  onChange: (value: RolloverGraduationValue) => void;
}) {
  return (
    <div className="rollover-graduation">
      <p className="rollover-graduation-summary">
        本次共有 {formatRolloverNumber(graduating)}{" "}
        名学生毕业，毕业生的档案和历史成绩保留，变成只读。
      </p>
      <span className="rollover-graduation-title">毕业生去哪里</span>
      <RadioGroup
        className="rollover-graduation-options"
        aria-label="毕业生去向"
        value={value}
        onChange={(next) => onChange(next as RolloverGraduationValue)}
      >
        {rolloverGraduationOptions.map((option) => {
          const disabled = option.value === "transfer";
          return (
            <Radio
              key={option.value}
              value={option.value}
              isDisabled={disabled}
            >
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                <Label>
                  <span className="rollover-choice-title">
                    {option.label}
                    {disabled && (
                      <span className="rollover-choice-tag">暂未开放</span>
                    )}
                  </span>
                  <span className="rollover-choice-description">
                    {option.description}
                  </span>
                </Label>
              </Radio.Content>
            </Radio>
          );
        })}
      </RadioGroup>
      <p className="rollover-graduation-note">
        本校是小学，只有最高年级办毕业。九年一贯制或完全中学，本校内部的小升初、初升高按升年级处理，不算毕业。
        “毕业并送到对口学校”尚未开放，先按只办毕业处理。
      </p>
    </div>
  );
}
