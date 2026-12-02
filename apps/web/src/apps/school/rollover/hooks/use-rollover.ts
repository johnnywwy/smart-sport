import type {
  ClassCalendarQuery,
  RolloverOptions,
} from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import type { RolloverScope } from "../rollover-state";
import {
  rolloverPreviewOptions,
  rolloverStudentOptions,
  rolloverViewOptions,
} from "./rollover-requests";

/** 概览与流程共用同一份状态；运行中每 3 秒自动刷新，直到 worker 完成。 */
export function useRollover(scope: RolloverScope) {
  return useQuery({
    ...rolloverViewOptions(scope),
    refetchInterval: (query) => {
      const status = query.state.data?.rollover?.status;
      return status === "pending" ||
        status === "running" ||
        status === "undoing"
        ? 3000
        : false;
    },
  });
}

export function useRolloverPreview(
  scope: RolloverScope,
  options: RolloverOptions,
) {
  return useQuery(rolloverPreviewOptions(scope, options));
}

export function useRolloverStudents(
  scope: RolloverScope,
  period: ClassCalendarQuery | null,
) {
  return useQuery(rolloverStudentOptions(scope, period));
}
