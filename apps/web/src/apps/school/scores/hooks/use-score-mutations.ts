import type {
  CreateScoreRecord,
  CreateScoreStandard,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  createScoreRecord,
  createScoreStandard,
  publishScoreRecord,
  refreshScores,
  type ScoreScope,
  updateScoreRecord,
} from "./score-requests";

export function useScoreMutations(scope: ScoreScope) {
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
      await refreshScores(client, scope);
    }
  }
  return {
    createRecord: (input: CreateScoreRecord, c: FormSubmissionContext) =>
      mutate(() => createScoreRecord(scope, input, c), "成绩已录入。", c),
    updateRecord: (
      id: string,
      input: { version: number; rawValue?: number },
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => updateScoreRecord(scope, id, input, c),
        "成绩原始值已更新，得分已重算。",
        c,
      ),
    publish: (
      id: string,
      input: { version: number; published: boolean },
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => publishScoreRecord(scope, id, input, c),
        input.published ? "成绩已发布。" : "成绩已撤回发布。",
        c,
      ),
    createStandard: (input: CreateScoreStandard, c: FormSubmissionContext) =>
      mutate(() => createScoreStandard(scope, input, c), "评分标准已保存。", c),
  };
}
