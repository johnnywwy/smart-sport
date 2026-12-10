import type { FeatureToggleSet } from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  deleteFeatureToggle,
  refreshFeatureToggles,
  setFeatureToggle,
} from "./feature-toggle-requests";

export function useFeatureToggleMutations(identityId: string) {
  const client = useQueryClient();

  async function mutate<T>(
    action: () => Promise<T>,
    message: string,
    context: FormSubmissionContext,
  ) {
    try {
      const result = await action();
      if (!context.signal.aborted)
        useApiEvents.getState().notifySuccess(message);
      return result;
    } finally {
      await refreshFeatureToggles(client, identityId);
    }
  }

  return {
    set: (input: FeatureToggleSet, context: FormSubmissionContext) =>
      mutate(
        () => setFeatureToggle(input, context),
        input.enabled ? "功能已开启。" : "功能已关闭，导航与接口将立即拦截。",
        context,
      ),
    remove: (id: string, version: number, context: FormSubmissionContext) =>
      mutate(
        () => deleteFeatureToggle(id, version, context),
        "开关行已删除，恢复按上层作用域解析。",
        context,
      ),
  };
}
