import { Stepper } from "@heroui-pro/react/stepper";
import type { CSSProperties, ReactNode } from "react";
import "./StepFlow.css";
export function StepFlow({
  steps,
  current,
  columns,
  children,
}: {
  steps: readonly string[];
  current: number;
  /** 步骤条列数；默认沿用开通向导的 6 列。 */
  columns?: number;
  children: ReactNode;
}) {
  return (
    <section
      className="step-flow"
      style={
        columns
          ? ({ "--step-flow-columns": columns } as CSSProperties)
          : undefined
      }
    >
      <Stepper aria-label="办理步骤" currentStep={current - 1}>
        {steps.map((label, index) => (
          <Stepper.Step
            key={label}
            aria-current={index + 1 === current ? "step" : undefined}
          >
            <Stepper.Indicator />
            <Stepper.Content>
              <Stepper.Title>{label}</Stepper.Title>
            </Stepper.Content>
          </Stepper.Step>
        ))}
      </Stepper>
      {children}
    </section>
  );
}
