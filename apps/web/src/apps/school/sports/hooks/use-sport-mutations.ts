import type { CreateSportTask, UpdateSportTask } from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  createSportTask,
  deleteSportTask,
  refreshSports,
  type SportScope,
  updateSportTask,
} from "./sport-requests";

export function useSportMutations(scope: SportScope) {
  const client = useQueryClient();
  async function mutate(
    action: () => Promise<unknown>,
    message: string,
    context: FormSubmissionContext,
  ) {
    try {
      await action();
      if (!context.signal.aborted)
        useApiEvents.getState().notifySuccess(message);
    } finally {
      await refreshSports(client, scope);
    }
  }
  return {
    create: (input: CreateSportTask, c: FormSubmissionContext) =>
      mutate(() => createSportTask(scope, input, c), "运动任务已布置。", c),
    update: (id: string, input: UpdateSportTask, c: FormSubmissionContext) =>
      mutate(() => updateSportTask(scope, id, input, c), "运动任务已更新。", c),
    remove: (id: string, version: number, c: FormSubmissionContext) =>
      mutate(
        () => deleteSportTask(scope, id, version, c),
        "运动任务已删除。",
        c,
      ),
  };
}
