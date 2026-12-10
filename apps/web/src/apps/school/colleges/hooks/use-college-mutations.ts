import type {
  CreateCollege,
  CreateMajor,
  UpdateCollege,
  UpdateMajor,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  type CollegeScope,
  createCollege,
  createMajor,
  deleteCollegeResource,
  refreshColleges,
  restoreCollegeResource,
  updateCollege,
  updateMajor,
} from "./college-requests";
export function useCollegeMutations(scope: CollegeScope) {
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
      await refreshColleges(client, scope);
    }
  }
  return {
    createCollege: (input: CreateCollege, c: FormSubmissionContext) =>
      mutate(() => createCollege(scope, input, c), "学院已新增。", c),
    createMajor: (input: CreateMajor, c: FormSubmissionContext) =>
      mutate(() => createMajor(scope, input, c), "专业已新增。", c),
    updateCollege: (
      id: string,
      input: UpdateCollege,
      c: FormSubmissionContext,
    ) => mutate(() => updateCollege(scope, id, input, c), "学院已更新。", c),
    updateMajor: (id: string, input: UpdateMajor, c: FormSubmissionContext) =>
      mutate(() => updateMajor(scope, id, input, c), "专业已更新。", c),
    remove: (
      kind: "college" | "major",
      id: string,
      version: number,
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => deleteCollegeResource(scope, kind, id, version, c),
        kind === "college" ? "学院已删除。" : "专业已删除。",
        c,
      ),
    restore: (
      kind: "college" | "major",
      id: string,
      version: number,
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => restoreCollegeResource(scope, kind, id, version, c),
        kind === "college" ? "学院已恢复。" : "专业已恢复。",
        c,
      ),
  };
}
