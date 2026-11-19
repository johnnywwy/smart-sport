import { Stepper } from "@heroui-pro/react/stepper";
import type { ReactNode } from "react";
import "./StepFlow.css";
export function StepFlow({
  steps,
  current,
  children,
}: {
  steps: readonly string[];
  current: number;
  children: ReactNode;
}) {
  return (
    <section className="step-flow">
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
            <Stepper.Separator />
          </Stepper.Step>
        ))}
      </Stepper>
      {children}
    </section>
  );
}
