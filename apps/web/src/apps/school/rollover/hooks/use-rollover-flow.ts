import type {
  RolloverAssignment,
  RolloverGraduation,
  RolloverOptions,
  RolloverRetention,
} from "@smart-sport/contracts";
import { useState } from "react";
import {
  defaultRolloverOptions,
  type RolloverScope,
  rolloverSteps,
} from "../rollover-state";
import { useRolloverPreview } from "./use-rollover";

/**
 * 五步流程的本地状态：保留“不跟着升级的学生”、毕业去向与任课方式，
 * 每次改动都用同一份 options 重新预览，保证页面数字与将要提交的内容一致。
 */
export function useRolloverFlow(scope: RolloverScope) {
  const [step, setStep] = useState(1);
  const [options, setOptions] = useState<RolloverOptions>(
    defaultRolloverOptions,
  );
  const preview = useRolloverPreview(scope, options);
  const lastStep = rolloverSteps.length;
  return {
    step,
    options,
    preview,
    lastStep,
    next: () => setStep((current) => Math.min(current + 1, lastStep)),
    back: () => setStep((current) => Math.max(current - 1, 1)),
    addRetained: (input: RolloverRetention) =>
      setOptions((previous) =>
        previous.retained.some((item) => item.studentId === input.studentId)
          ? previous
          : { ...previous, retained: [...previous.retained, input] },
      ),
    removeRetained: (studentId: string) =>
      setOptions((previous) => ({
        ...previous,
        retained: previous.retained.filter(
          (item) => item.studentId !== studentId,
        ),
      })),
    setGraduation: (graduation: RolloverGraduation) =>
      setOptions((previous) => ({ ...previous, graduation })),
    setAssignments: (assignments: RolloverAssignment) =>
      setOptions((previous) => ({ ...previous, assignments })),
  };
}
