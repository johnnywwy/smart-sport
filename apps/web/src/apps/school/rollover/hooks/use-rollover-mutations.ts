import type { RolloverRun, RolloverUndo } from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import type { RolloverScope } from "../rollover-state";
import {
  refreshRollover,
  runRollover,
  undoRollover,
} from "./rollover-requests";

/** 升级与撤回统一走 2 秒右上角提示；请求结束后刷新状态让页面跟随 worker。 */
export function useRolloverMutations(scope: RolloverScope) {
  const client = useQueryClient();
  async function mutate<T>(
    action: () => Promise<T>,
    message: string,
    context: FormSubmissionContext,
  ) {
    try {
      const result = await action();
      if (!context.signal.aborted) {
        useApiEvents.getState().notifySuccess(message);
      }
      return result;
    } finally {
      await refreshRollover(client, scope);
    }
  }
  return {
    run: (input: RolloverRun, context: FormSubmissionContext) =>
      mutate(
        () => runRollover(scope, input, context),
        "已开始升级，完成后会显示结果。",
        context,
      ),
    undo: (input: RolloverUndo, context: FormSubmissionContext) =>
      mutate(
        () => undoRollover(scope, input, context),
        "已开始撤回，完成后会恢复升级前的状态。",
        context,
      ),
  };
}
